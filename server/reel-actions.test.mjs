import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getReelActionStats, reelActionKey } from './reel-actions.mjs';

test('reel action keys stay stable across clients', () => {
  assert.equal(reelActionKey({ category: 'a1-a2', unit: '1', word: 'about', id: 'clip-1' }), 'a1-a2:1:about:clip-1');
});

test('public counts and current user state are returned separately', async () => {
  const pool = {
    query: async (sql) => {
      if (sql.includes('COUNT(*)')) return { rows: [
        { reel_key: 'a1-a2:1:about:clip-1', action: 'liked', count: 3 },
        { reel_key: 'a1-a2:1:about:clip-1', action: 'saved', count: 2 },
      ] };
      return { rows: [{ reel_key: 'a1-a2:1:about:clip-1', action: 'liked' }] };
    },
  };
  const result = await getReelActionStats(pool, ['a1-a2:1:about:clip-1'], 'user-1');
  assert.deepEqual(result['a1-a2:1:about:clip-1'], { liked: true, saved: false, likeCount: 3, saveCount: 2 });
});
