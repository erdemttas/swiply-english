import { httpError } from './accounts.mjs';
import { PRIVACY_VERSION, TERMS_VERSION } from './legal.mjs';

export function consentAccepted(body) {
  return body?.acceptTerms === true && body?.acceptPrivacy === true;
}

export function requireConsent(body) {
  if (!consentAccepted(body)) {
    throw Object.assign(httpError(428, 'Devam etmek için Kullanım Koşulları ve Gizlilik Politikası onayını vermelisin.'), { code: 'CONSENT_REQUIRED' });
  }
}

export async function hasCurrentConsent(pool, userId) {
  const result = await pool.query(
    'SELECT 1 FROM account_consents WHERE user_id=$1 AND terms_version=$2 AND privacy_version=$3 LIMIT 1',
    [userId, TERMS_VERSION, PRIVACY_VERSION],
  );
  return Boolean(result.rows[0]);
}

export async function recordConsent(pool, userId, source = 'auth') {
  await pool.query(
    `INSERT INTO account_consents(user_id,terms_version,privacy_version,source)
     VALUES($1,$2,$3,$4)`,
    [userId, TERMS_VERSION, PRIVACY_VERSION, source],
  );
}

export async function requireCurrentConsentForExistingUser(pool, user, body, source = 'auth') {
  if (await hasCurrentConsent(pool, user.id)) return;
  requireConsent(body);
  await recordConsent(pool, user.id, source);
}
