import { createHash, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { hashPassword, httpError } from './accounts.mjs';

const TOKEN_TTL_MINUTES = 30;

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function resetConfig() {
  const host = String(process.env.SMTP_HOST || 'smtp-relay.brevo.com').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').trim();
  const from = String(process.env.MAIL_FROM || user).trim();
  const baseUrl = String(process.env.PASSWORD_RESET_URL_BASE || 'swiplyenglish://reset-password').trim().replace(/\/$/, '');
  if (!host || !Number.isInteger(port) || !user || !pass || !from || !baseUrl) throw httpError(503, 'Şifre yenileme e-posta servisi henüz yapılandırılmadı.');
  return { host, port, secure, user, pass, from, baseUrl };
}

async function sendResetEmail({ host, port, secure, user, pass, from, to, link }) {
  const transporter = nodemailer.createTransport({ host, port, secure, auth: { user, pass } });
  try {
    await transporter.sendMail({
      from,
      to,
      subject: 'Swiply English şifre yenileme bağlantın',
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#17233F"><h2>Şifreni yenile</h2><p>Swiply English hesabın için yeni bir şifre oluşturmak istedin.</p><p><a href="${link}" style="display:inline-block;padding:12px 18px;background:#4F80F7;color:white;border-radius:10px;text-decoration:none">Şifremi yenile</a></p><p>Bu bağlantı ${TOKEN_TTL_MINUTES} dakika geçerlidir. İsteği sen yapmadıysan bu e-postayı yok sayabilirsin.</p></div>`,
    });
  } catch (error) {
    console.error('Password reset email:', error?.message || error);
    throw httpError(503, 'Şifre yenileme e-postası gönderilemedi.');
  } finally {
    transporter.close();
  }
}

export async function requestPasswordReset(pool, rawEmail) {
  const config = resetConfig();
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw httpError(400, 'Geçerli bir e-posta adresi gir.');

  const result = await pool.query('SELECT id,email FROM app_users WHERE email=$1 AND auth_provider=\'password\' AND password_hash IS NOT NULL', [email]);
  if (!result.rows[0]) return { ok: true };

  const token = randomBytes(32).toString('hex');
  await pool.query('DELETE FROM password_reset_tokens WHERE user_id=$1', [result.rows[0].id]);
  await pool.query("INSERT INTO password_reset_tokens(token_hash,user_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '30 minutes')", [tokenHash(token), result.rows[0].id]);
  const link = `${config.baseUrl}?token=${encodeURIComponent(token)}`;
  await sendResetEmail({ ...config, to: result.rows[0].email, link });
  return { ok: true };
}

export async function resetPassword(pool, rawToken, rawPassword) {
  const token = String(rawToken || '').trim();
  const password = rawPassword;
  if (!/^[a-f0-9]{64}$/.test(token) || typeof password !== 'string' || password.length < 6 || password.length > 128) throw httpError(400, 'Şifre bağlantısı geçersiz veya şifre en az 6 karakter olmalı.');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query('SELECT user_id FROM password_reset_tokens WHERE token_hash=$1 AND used_at IS NULL AND expires_at>NOW() FOR UPDATE', [tokenHash(token)]);
    if (!result.rows[0]) throw httpError(400, 'Şifre yenileme bağlantısı geçersiz veya süresi dolmuş.');
    const passwordHash = await hashPassword(password);
    await client.query('UPDATE app_users SET password_hash=$1,auth_provider=\'password\' WHERE id=$2', [passwordHash, result.rows[0].user_id]);
    await client.query('UPDATE password_reset_tokens SET used_at=NOW() WHERE token_hash=$1', [tokenHash(token)]);
    await client.query('DELETE FROM app_sessions WHERE user_id=$1', [result.rows[0].user_id]);
    await client.query('COMMIT');
    return { ok: true };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
