import { jwtVerify, createRemoteJWKSet } from 'jose';
import { randomUUID } from 'node:crypto';
import { createSession, httpError } from './accounts.mjs';
import { requireConsent, requireCurrentConsentForExistingUser, recordConsent } from './consent.mjs';
import './env.mjs';

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

function googleClientId() {
  const value = String(process.env.GOOGLE_WEB_CLIENT_ID || '').trim();
  if (!value) throw Object.assign(new Error('Google giriş henüz yapılandırılmadı.'), { status: 503 });
  return value;
}

export async function signInWithGoogle(pool, idToken, body = {}) {
  if (typeof idToken !== 'string' || idToken.length < 100 || idToken.length > 10000) throw httpError(400, 'Google kimlik tokenı geçersiz.');
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, googleKeys, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: googleClientId() }));
  } catch { throw httpError(401, 'Google hesabı doğrulanamadı.'); }
  const subject = typeof payload.sub === 'string' ? payload.sub : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 60) : 'Swiply kullanıcısı';
  const avatarUrl = typeof payload.picture === 'string' ? payload.picture.slice(0, 2000) : null;
  if (!subject || !email || !emailVerified) throw httpError(401, 'Google hesabının doğrulanmış e-posta adresi gerekli.');

  const bySubject = await pool.query('SELECT id,email,name,avatar_url FROM app_users WHERE google_subject=$1', [subject]);
  if (bySubject.rows[0]) {
    await requireCurrentConsentForExistingUser(pool, bySubject.rows[0], body, 'google');
    return createSession(pool, bySubject.rows[0]);
  }
  const byEmail = await pool.query('SELECT id FROM app_users WHERE email=$1', [email]);
  if (byEmail.rows[0]) throw httpError(409, 'Bu e-posta zaten şifreli bir hesapta kayıtlı. Önce e-posta ile giriş yap.');
  requireConsent(body);
  const result = await pool.query(`INSERT INTO app_users(id,email,name,password_hash,avatar_url,auth_provider,google_subject)
    VALUES($1,$2,$3,NULL,$4,'google',$5) RETURNING id,email,name,avatar_url`, [randomUUID(), email, name || 'Swiply kullanıcısı', avatarUrl, subject]);
  await recordConsent(pool, result.rows[0].id, 'google');
  return createSession(pool, result.rows[0]);
}
