import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captionAtTime, captionLines, normalizeCaptions } from '../src/captions.ts';
import { defaultPreferences, normalizePreferences, fitVideoFrame } from '../src/playbackPreferences.ts';

const cues = normalizeCaptions({ cues: [
  { start: 0, end: 2.2, english: 'This dreamy guy is taking', turkish: 'Bu hayalperest adam' },
  { start: 2.2, end: 3.42, english: 'my girlfriend out for a', turkish: 'kız arkadaşımı bir' },
  { start: 4.92, end: 6.24, english: "isn't even about you. I", turkish: 'sadece seninle ilgili değil. Ben', words: [{ text: 'about', target: true, start: 5.3, end: 5.68 }] },
] });

test('captions follow clip-relative time, switch at exact boundaries and clear in gaps', () => {
  assert.equal(captionAtTime(cues, 0), cues[0]);
  assert.equal(captionAtTime(cues, 2.199), cues[0]);
  assert.equal(captionAtTime(cues, 2.2), cues[1]);
  assert.equal(captionAtTime(cues, 3.8), undefined);
  assert.equal(captionAtTime(cues, 5.4), cues[2]);
  assert.equal(captionAtTime(cues, 6.24), undefined);
  assert.equal(captionAtTime(cues, 129.84), undefined);
  assert.equal(captionAtTime(cues, 0), cues[0]);
});

test('subtitle language options never leak the other language', () => {
  assert.deepEqual(captionLines(cues[0], 'en'), { english: cues[0].english, turkish: '' });
  assert.deepEqual(captionLines(cues[0], 'tr'), { english: '', turkish: cues[0].turkish });
  assert.deepEqual(captionLines(cues[0], 'both'), { english: cues[0].english, turkish: cues[0].turkish });
  assert.deepEqual(captionLines(undefined, 'both'), { english: '', turkish: '' });
});

test('malformed captions are ignored and target-word metadata is preserved', () => {
  assert.deepEqual(normalizeCaptions(null), []);
  assert.deepEqual(normalizeCaptions({ cues: [{ start: 3, end: 1 }, { start: -1, end: 1 }] }), []);
  assert.equal(cues[2].words[0].target, true);
  assert.equal(captionAtTime(cues, NaN), undefined);
});

test('default playback is bilingual and fill; all six choices survive serialization', () => {
  assert.deepEqual(defaultPreferences, { subtitles: 'both', layout: 'fill' });
  assert.deepEqual(normalizePreferences({ subtitles: 'invalid', layout: 'invalid' }), defaultPreferences);
  for (const subtitles of ['en', 'tr', 'both']) for (const layout of ['fill', 'blur']) {
    const preferences = { subtitles, layout };
    assert.deepEqual(normalizePreferences(JSON.parse(JSON.stringify(preferences))), preferences);
  }
});

test('centered horizontal video exposes top and bottom background without cropping', () => {
  const frame = fitVideoFrame(360, 640, 1920, 1080);
  assert.equal(frame.width, 360);
  assert.equal(frame.height, 202.5);
  assert.equal(frame.left, 0);
  assert.equal(frame.top, 218.75);
});

test('centered portrait video preserves aspect ratio in a landscape viewport', () => {
  const frame = fitVideoFrame(640, 360, 1080, 1920);
  assert.equal(frame.height, 360);
  assert.equal(frame.width, 202.5);
  assert.equal(frame.top, 0);
  assert.equal(frame.left, 218.75);
});
