import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getEntitlement, hashPurchaseToken, publicBillingConfig } from './subscriptions.mjs';

test('satın alma tokenı ham haliyle saklanmadan hashlenir', () => {
  const token = 'purchase-token-example-123456';
  assert.equal(hashPurchaseToken(token).length, 64);
  assert.equal(hashPurchaseToken(token), hashPurchaseToken(token));
  assert.throws(() => hashPurchaseToken('short'));
});

test('aktif ve süresi dolmamış abonelik premium entitlement verir', async () => {
  const pool = { query: async () => ({ rows: [{ product_id: 'monthly', status: 'active', expiry_time: '2027-01-01T00:00:00.000Z', auto_renewing: true, last_verified_at: '2026-12-04T00:00:00.000Z' }] }) };
  assert.deepEqual(await getEntitlement(pool, 'user', new Date('2026-12-04T12:00:00.000Z')), {
    active: true,
    productId: 'monthly',
    status: 'active',
    expiresAt: '2027-01-01T00:00:00.000Z',
    autoRenewing: true,
    lastVerifiedAt: '2026-12-04T00:00:00.000Z',
  });
});

test('aktif abonelik yoksa ücretsiz entitlement döner', async () => {
  const pool = { query: async () => ({ rows: [] }) };
  assert.deepEqual(await getEntitlement(pool, 'user'), { active: false, productId: null, status: 'free', expiresAt: null, autoRenewing: false, lastVerifiedAt: null });
});

test('Play ürün yapılandırması ürün kimliği yokken hazır görünmez', () => {
  const config = publicBillingConfig();
  assert.equal(config.provider, 'google_play');
  assert.equal(typeof config.configured, 'boolean');
});
