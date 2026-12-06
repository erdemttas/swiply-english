import test from 'node:test';
import assert from 'node:assert/strict';
import { consentAccepted, requireConsent } from './consent.mjs';

test('consent requires both current legal documents', () => {
  assert.equal(consentAccepted({ acceptTerms: true, acceptPrivacy: true }), true);
  assert.equal(consentAccepted({ acceptTerms: true, acceptPrivacy: false }), false);
  assert.equal(consentAccepted({ acceptTerms: false, acceptPrivacy: true }), false);
  assert.throws(() => requireConsent({ acceptTerms: true, acceptPrivacy: false }), error => error.status === 428 && error.code === 'CONSENT_REQUIRED');
});
