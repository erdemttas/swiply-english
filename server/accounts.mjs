import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { requireCurrentConsentForExistingUser, recordConsent, requireConsent } from './consent.mjs';
const derive = promisify(scrypt);
const digest = token => createHash('sha256').update(token).digest('hex');
export const httpError = (status, message) => Object.assign(new Error(message), { status });
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await derive(password, salt, 64)).toString('hex')}`;
}
export async function verifyPassword(password, hash) {
  const [salt, value] = hash.split(':');
  const actual = await derive(password, salt, 64);
  const expected = Buffer.from(value, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export async function authenticate(pool, req) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1];
  if (!token) throw httpError(401, 'Lütfen hesabına giriş yap.');
  const result = await pool.query('SELECT u.id,u.email,u.name,u.avatar_url FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW()', [digest(token)]);
  if (!result.rows[0]) throw httpError(401, 'Oturum sona erdi. Tekrar giriş yap.');
  return result.rows[0];
}
export async function signIn(pool, body, register) {
  const email = String(body.email || '').trim().toLowerCase();
  const password = body.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof password !== 'string' || password.length < 6 || password.length > 128) throw httpError(400, 'Geçerli bir e-posta ve en az 6 karakter şifre gir.');
  let user;
  if (register) {
    requireConsent(body);
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name) throw httpError(400, 'Adını gir.');
    try {
      const result = await pool.query('INSERT INTO app_users(id,email,name,password_hash) VALUES($1,$2,$3,$4) RETURNING id,email,name,avatar_url', [randomUUID(), email, name, await hashPassword(password)]);
      user = result.rows[0];
      await recordConsent(pool, user.id, 'auth');
    } catch (e) { if (e.code === '23505') throw httpError(409, 'Bu e-posta zaten kayıtlı. Giriş yap.'); throw e; }
  } else {
    const result = await pool.query('SELECT * FROM app_users WHERE email=$1', [email]);
    const found = result.rows[0];
    if (!found || typeof found.password_hash !== 'string' || !(await verifyPassword(password, found.password_hash))) throw httpError(401, 'E-posta veya şifre yanlış.');
    user = { id: found.id, email: found.email, name: found.name, avatar_url: found.avatar_url };
    await requireCurrentConsentForExistingUser(pool, user, body, 'auth');
  }
  return createSession(pool, user);
}
export async function signOut(pool, req) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  await pool.query('DELETE FROM app_sessions WHERE token_hash=$1', [digest(token)]);
}

export async function createSession(pool, user) {
  const token = randomBytes(32).toString('hex');
  await pool.query("INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '90 days')", [digest(token), user.id]);
  return { token, user };
}
