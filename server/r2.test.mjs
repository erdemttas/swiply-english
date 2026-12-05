import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flattenReels, buildReelFeed, clipPlaybackWindow } from './r2.mjs';

test('20-word catalog produces only playable videos and preserves vocabulary metadata', () => {
  const words = Array.from({ length: 20 }, (_, index) => ({
    word: `word-${index}`, turkish: `anlam-${index}`, type: 'noun',
    clips: index === 0 ? [] : [{ clip_id: `clip-${index}`, source_video_id: 'Dk2ULuofgAI', video_url: `https://example.test/${index}.mp4` }],
  }));
  words[1].sentence1 = 'This is a word.';
  words[1].translation1 = 'Bu bir kelime.';
  const reels = flattenReels({ unit: '3', words });
  assert.equal(reels.length, 19);
  assert.equal(reels[0].unit, '3');
  assert.equal(reels[0].word, 'word-1');
  assert.equal(reels[0].turkish, 'anlam-1');
  assert.deepEqual(reels[0].examples, [{ en: 'This is a word.', tr: 'Bu bir kelime.' }]);
});

test('missing or invalid video links produce an empty feed', () => {
  const reels = flattenReels({ unit: '1', words: [
    { word: 'about' },
    { word: 'above', clips: [{}, { video_url: '' }, { video_url: 12 }, { video_url: 'not-a-video-url' }] },
  ] });
  assert.deepEqual(reels, []);
});

test('multiple clips preserve their order, captions and examples', () => {
  const examples = [{ en: 'I go home.', tr: 'Eve giderim.' }];
  const reels = flattenReels({ unit: '7', words: [{ word: 'home', examples, clips: [
    { clip_id: 'first', source_video_id: 'Dk2ULuofgAI', video_url: 'https://example.test/1.mp4', captions_url: 'https://example.test/1.json' },
    { clip_id: 'second', youtube_video_id: 'IOxYUCTxTYw', video_url: 'https://example.test/2.mp4' },
  ] }] });
  assert.deepEqual(reels.map(item => item.id), ['first', 'second']);
  assert.deepEqual(reels.map(item => item.youtubeVideoId), ['Dk2ULuofgAI', 'IOxYUCTxTYw']);
  assert.equal(reels[0].videoUrl, 'https://www.youtube.com/watch?v=Dk2ULuofgAI');
  assert.deepEqual(reels[0].examples, examples);
  assert.equal(reels[0].captionsUrl, 'https://example.test/1.json');
});

test('words without videos remain available with both examples on the reverse side', () => {
  const examples = [{ en: 'It is about me.', tr: 'Benim hakkımda.' }, { en: 'It is about ten.', tr: 'Saat yaklaşık on.' }];
  const feed = buildReelFeed({ unit: '1', words: [{ word: 'about', turkish: 'hakkında', examples }] });
  assert.equal(feed.length, 1);
  assert.equal(feed[0].videoUrl, null);
  assert.equal(feed[0].word, 'about');
  assert.deepEqual(feed[0].examples, examples);
});

test('mixed catalogs include available clips and placeholders for missing videos', () => {
  const feed = buildReelFeed({ unit: '1', words: [
    { word: 'about', clips: [{ clip_id: 'clip-about', source_video_id: 'Dk2ULuofgAI', video_url: 'https://example.test/about.mp4' }] },
    { word: 'afterwards' },
  ] });
  assert.equal(feed.length, 2);
  assert.equal(feed[0].videoUrl, 'https://www.youtube.com/watch?v=Dk2ULuofgAI');
  assert.equal(feed[1].videoUrl, null);
});

test('MP4-only clips and malformed YouTube IDs never fall back to R2 playback', () => {
  assert.deepEqual(flattenReels({ unit: '1', words: [{ word: 'test', clips: [
    { video_url: 'https://media.example/video.mp4' },
    { source_video_id: '<script>bad</script>' },
  ] }] }), []);
});

test('new YouTube windows use actual cut times without applying context twice', () => {
  assert.deepEqual(clipPlaybackWindow({ playback_source: 'youtube', word_start: 60, start: 55, end: 69, caption_offset: 55 }),
    { start: 55, end: 69, captionOffset: 55 });
});

test('legacy R2 captions retain their original minus-five/plus-nine audio clock', () => {
  assert.deepEqual(clipPlaybackWindow({ video_key: 'old/video.mp4', start: 60.8, end: 62.64 }),
    { start: 55.8, end: 69.8, captionOffset: 55.8 });
  assert.deepEqual(clipPlaybackWindow({ video_key: 'old/video.mp4', start: 2, end: 4 }),
    { start: 0, end: 11, captionOffset: 0 });
  assert.equal(clipPlaybackWindow({ video_key: 'old/video.mp4', start: 60, end: 80 }).end, 80);
});
