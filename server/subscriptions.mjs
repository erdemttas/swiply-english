import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import './env.mjs';

export const SUBSCRIPTION_PRODUCT_ID = process.env.GOOGLE_PLAY_SUBSCRIPTION_PRODUCT_ID || '';

export function hashPurchaseToken(token) {
  if (typeof token !== 'string' || token.length < 16 || token.length > 4096) {
    throw new Error('Google Play satın alma tokenı geçersiz.');
  }
  return createHash('sha256').update(token).digest('hex');
}

export async function getEntitlement(pool, userId, now = new Date()) {
  const result = await pool.query(
    `SELECT product_id, status, expiry_time, auto_renewing, last_verified_at
       FROM app_subscriptions
      WHERE user_id=$1
        AND status IN ('active','grace')
        AND expiry_time > $2
      ORDER BY expiry_time DESC
      LIMIT 1`,
    [userId, now],
  );
  const subscription = result.rows[0];
  return {
    active: Boolean(subscription),
    productId: subscription?.product_id || null,
    status: subscription?.status || 'free',
    expiresAt: subscription?.expiry_time ? new Date(subscription.expiry_time).toISOString() : null,
    autoRenewing: Boolean(subscription?.auto_renewing),
    lastVerifiedAt: subscription?.last_verified_at ? new Date(subscription.last_verified_at).toISOString() : null,
  };
}

export function publicBillingConfig() {
  return {
    provider: 'google_play',
    monthlyProductId: SUBSCRIPTION_PRODUCT_ID || null,
    configured: Boolean(SUBSCRIPTION_PRODUCT_ID),
  };
}

let accessTokenCache = null;

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

function googleServiceAccount() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!raw && (!file || !existsSync(file))) return null;
  try { return JSON.parse(raw || readFileSync(file, 'utf8')); }
  catch { throw new Error('Google Play servis hesabı JSON yapılandırması geçersiz.'); }
}

function googleConfig() {
  const packageName = String(process.env.GOOGLE_PLAY_PACKAGE_NAME || '').trim();
  const serviceAccount = googleServiceAccount();
  if (!packageName || !serviceAccount?.client_email || !serviceAccount?.private_key) {
    throw Object.assign(new Error('Google Play doğrulaması henüz yapılandırılmadı.'), { status: 503 });
  }
  return { packageName, serviceAccount };
}

async function googleAccessToken(serviceAccount) {
  if (accessTokenCache && accessTokenCache.expiresAt > Date.now() + 60_000) return accessTokenCache.value;
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token',
    iat: issuedAt,
    exp: issuedAt + 3600,
  }));
  const { createSign } = await import('node:crypto');
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const assertion = `${header}.${claims}.${signer.sign(serviceAccount.private_key, 'base64url')}`;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const data = await response.json();
  if (!response.ok || typeof data.access_token !== 'string') throw new Error('Google Play erişim tokenı alınamadı.');
  accessTokenCache = { value: data.access_token, expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000 };
  return accessTokenCache.value;
}

const stateMap = {
  SUBSCRIPTION_STATE_PENDING: 'pending',
  SUBSCRIPTION_STATE_ACTIVE: 'active',
  SUBSCRIPTION_STATE_IN_GRACE_PERIOD: 'grace',
  SUBSCRIPTION_STATE_ON_HOLD: 'hold',
  SUBSCRIPTION_STATE_CANCELED: 'canceled',
  SUBSCRIPTION_STATE_EXPIRED: 'expired',
  SUBSCRIPTION_STATE_PAUSED: 'paused',
};

function normalizePurchase(purchase) {
  const lineItem = purchase.lineItems?.find(item => item.productId === SUBSCRIPTION_PRODUCT_ID) || purchase.lineItems?.[0];
  if (!lineItem?.productId || !lineItem.expiryTime) throw Object.assign(new Error('Google Play yanıtında abonelik ürünü bulunamadı.'), { status: 400 });
  const expiryTime = new Date(lineItem.expiryTime);
  if (Number.isNaN(expiryTime.getTime())) throw new Error('Google Play bitiş tarihi geçersiz.');
  return {
    productId: lineItem.productId,
    status: stateMap[purchase.subscriptionState] || 'expired',
    purchaseTime: purchase.startTime ? new Date(purchase.startTime) : null,
    expiryTime,
    orderId: lineItem.latestSuccessfulOrderId || purchase.latestOrderId || null,
    autoRenewing: Boolean(lineItem.autoRenewingPlan?.autoRenewEnabled),
    acknowledged: purchase.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
  };
}

async function googleRequest(path, options = {}) {
  const { serviceAccount } = googleConfig();
  const token = await googleAccessToken(serviceAccount);
  const response = await fetch(path, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) } });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) throw Object.assign(new Error(data?.error?.message || 'Google Play isteği başarısız.'), { status: response.status >= 500 ? 503 : 400 });
  return data;
}

export async function verifyGooglePurchase(pool, userId, purchaseToken) {
  const tokenHash = hashPurchaseToken(purchaseToken);
  const { packageName } = googleConfig();
  const purchase = await googleRequest(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(packageName)}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`);
  const normalized = normalizePurchase(purchase);
  if (SUBSCRIPTION_PRODUCT_ID && normalized.productId !== SUBSCRIPTION_PRODUCT_ID) throw Object.assign(new Error('Bu satın alma Swiply aboneliğine ait değil.'), { status: 400 });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT user_id FROM app_subscriptions WHERE purchase_token_hash=$1 FOR UPDATE', [tokenHash]);
    if (existing.rows[0] && existing.rows[0].user_id !== userId) throw Object.assign(new Error('Bu Google Play satın alması başka bir hesaba bağlı.'), { status: 409 });
    await client.query(`INSERT INTO app_subscriptions(user_id,provider,product_id,purchase_token_hash,order_id,status,purchase_time,expiry_time,auto_renewing,acknowledged,last_verified_at,raw_payload,updated_at)
      VALUES($1,'google_play',$2,$3,$4,$5,$6,$7,$8,$9,NOW(),$10,NOW())
      ON CONFLICT(purchase_token_hash) DO UPDATE SET order_id=EXCLUDED.order_id,status=EXCLUDED.status,purchase_time=EXCLUDED.purchase_time,expiry_time=EXCLUDED.expiry_time,auto_renewing=EXCLUDED.auto_renewing,acknowledged=EXCLUDED.acknowledged,last_verified_at=NOW(),raw_payload=EXCLUDED.raw_payload,updated_at=NOW()`,
      [userId, normalized.productId, tokenHash, normalized.orderId, normalized.status, normalized.purchaseTime, normalized.expiryTime, normalized.autoRenewing, normalized.acknowledged, purchase]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }

  if (!normalized.acknowledged && normalized.status !== 'expired' && normalized.status !== 'canceled') {
    await googleRequest(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(packageName)}/purchases/subscriptions/${encodeURIComponent(normalized.productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  }
  return getEntitlement(pool, userId);
}
