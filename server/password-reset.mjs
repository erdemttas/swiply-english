import { createHash, randomInt } from 'node:crypto';
import nodemailer from 'nodemailer';
import { hashPassword, httpError } from './accounts.mjs';

const TOKEN_TTL_MINUTES = 1;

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
  if (!host || !Number.isInteger(port) || !user || !pass || !from) throw httpError(503, 'Şifre yenileme e-posta servisi henüz yapılandırılmadı.');
  return { host, port, secure, user, pass, from };
}

async function sendResetEmail({ host, port, secure, user, pass, from, to, code }) {
  const transporter = nodemailer.createTransport({ host, port, secure, auth: { user, pass } });
  try {
    await transporter.sendMail({
      from,
      to,
      subject: 'Swiply English şifre yenileme kodun',
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#17233F;max-width:560px;margin:0 auto"><h2 style="color:#17233F">Swiply English şifre yenileme</h2><p>Bu e-posta, <strong>Swiply English uygulamasının resmi hesabından</strong> şifre yenileme isteğin üzerine gönderildi.</p><p>Uygulamadaki şifre yenileme ekranına aşağıdaki 6 haneli kodu yaz:</p><div style="margin:24px 0;padding:18px;text-align:center;background:#EEF4FF;border-radius:14px;color:#4F80F7;font-size:32px;font-weight:700;letter-spacing:8px">${code}</div><p>Bu kod ${TOKEN_TTL_MINUTES} dakika geçerlidir ve yalnızca bir kez kullanılabilir.</p><p style="color:#667085;font-size:13px">Bu isteği sen yapmadıysan e-postayı yok sayabilirsin. Swiply English destek ekibi senden asla şifreni veya doğrulama kodunu istemez.</p><hr style="border:0;border-top:1px solid #E7ECF5;margin:24px 0"><p style="color:#667085;font-size:12px">Bu otomatik mesaj Swiply English uygulaması tarafından gönderilmiştir.</p></div>`,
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

  const token = String(randomInt(100000, 1000000));
  await pool.query('DELETE FROM password_reset_tokens WHERE user_id=$1', [result.rows[0].id]);
  await pool.query("INSERT INTO password_reset_tokens(token_hash,user_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '1 minute')", [tokenHash(token), result.rows[0].id]);
  await sendResetEmail({ ...config, to: result.rows[0].email, code: token });
  return { ok: true };
}

export async function resetPassword(pool, rawToken, rawPassword) {
  const token = String(rawToken || '').trim();
  const password = rawPassword;
  if (!/^(?:\d{6}|[a-f0-9]{64})$/.test(token) || typeof password !== 'string' || password.length < 6 || password.length > 128) throw httpError(400, 'Şifre yenileme kodu geçersiz veya şifre en az 6 karakter olmalı.');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query('SELECT user_id FROM password_reset_tokens WHERE token_hash=$1 AND used_at IS NULL AND expires_at>NOW() FOR UPDATE', [tokenHash(token)]);
    if (!result.rows[0]) throw httpError(400, 'Şifre yenileme kodu geçersiz veya süresi dolmuş.');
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

export async function verifyPasswordResetCode(pool, rawToken) {
  const token = String(rawToken || '').trim();
  if (!/^(?:\d{6}|[a-f0-9]{64})$/.test(token)) throw httpError(400, '6 haneli kod geçersiz.');
  const result = await pool.query('SELECT 1 FROM password_reset_tokens WHERE token_hash=$1 AND used_at IS NULL AND expires_at>NOW()', [tokenHash(token)]);
  if (!result.rows[0]) throw httpError(400, 'Kod geçersiz veya süresi dolmuş.');
  return { ok: true };
}
