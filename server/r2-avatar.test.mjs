import test from 'node:test';
import assert from 'node:assert/strict';
import { profileAvatarKey } from './r2.mjs';

test('profile avatar deletion uses only the user-owned deterministic R2 key', () => {
  assert.equal(profileAvatarKey('abc-123'), 'v1/profiles/abc-123/avatar.jpg');
  assert.equal(profileAvatarKey('../other-user'), 'v1/profiles/other-user/avatar.jpg');
  assert.equal(profileAvatarKey(''), '');
});
