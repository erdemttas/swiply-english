import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swipeTarget } from '../src/reelSwipe.ts';

test('short slow swipes change one reel in either direction', () => {
  assert.equal(swipeTarget(4, 20, -24, 0), 5);
  assert.equal(swipeTarget(4, 20, 24, 0), 3);
});
test('quick short flicks work while touch jitter does not', () => {
  assert.equal(swipeTarget(4, 20, -12, -0.8), 5);
  assert.equal(swipeTarget(4, 20, 12, 0.8), 3);
  assert.equal(swipeTarget(4, 20, 5, 2), 4);
  assert.equal(swipeTarget(4, 20, 15, 0.05), 4);
});
test('long fast swipes cannot skip multiple reels or exceed list bounds', () => {
  assert.equal(swipeTarget(4, 20, -1500, -5), 5);
  assert.equal(swipeTarget(4, 20, 1500, 5), 3);
  assert.equal(swipeTarget(0, 20, 80, 1), 0);
  assert.equal(swipeTarget(19, 20, -80, -1), 19);
  assert.equal(swipeTarget(0, 0, -80, -1), 0);
});
