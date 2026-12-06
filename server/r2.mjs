import './env.mjs';
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const config = {
  accountId: process.env.R2_ACCOUNT_ID,
  bucket: process.env.R2_BUCKET || 'swiply-video',
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  publicBaseUrl: (process.env.R2_PUBLIC_BASE_URL || '').replace(/\/$/, ''),
  catalogPrefix: process.env.R2_CATALOG_PREFIX || 'v1/catalog/units/',
};

const client = config.accountId && config.accessKeyId && config.secretAccessKey
  ? new S3Client({ region: 'auto', endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`, credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } })
  : null;

export function r2Configured() { return Boolean(client && config.bucket && config.publicBaseUrl); }
function r2StorageConfigured() { return Boolean(client && config.bucket); }
function safeProfileId(profileId) { return String(profileId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80); }
export function profileAvatarKey(profileId) {
  const safeId = safeProfileId(profileId);
  return safeId ? `v1/profiles/${safeId}/avatar.jpg` : '';
}
function publicUrl(key) { return `${config.publicBaseUrl}/${key.split('/').map(encodeURIComponent).join('/')}`; }
async function bodyText(body) { return body?.transformToString ? body.transformToString() : ''; }

export async function uploadProfileAvatar({ profileId, base64, contentType = 'image/jpeg' }) {
  if (!r2Configured()) throw new Error('R2 ayarları eksik. .env dosyasını doldur.');
  const key = profileAvatarKey(profileId);
  if (!key || typeof base64 !== 'string' || base64.length < 100) throw new Error('Profil fotoğrafı verisi geçersiz.');
  await client.send(new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: Buffer.from(base64, 'base64'), ContentType: contentType.startsWith('image/') ? contentType : 'image/jpeg', CacheControl: 'public, max-age=31536000' }));
  return { key, url: publicUrl(key) };
}

export async function deleteProfileAvatar({ profileId }) {
  const key = profileAvatarKey(profileId);
  if (!key || !r2StorageConfigured()) return { deleted: false, skipped: true };
  await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
  return { deleted: true, key };
}

export async function getUnitCatalog(category = 'a1-a2', unit = '1') {
  if (!r2Configured()) throw new Error('R2 ayarları eksik. .env dosyasını doldur.');
  const key = `${config.catalogPrefix}${category}/unit-${unit}.json`;
  const result = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
  const data = JSON.parse(await bodyText(result.Body));
  if (!data || !Array.isArray(data.words)) throw new Error('R2 katalog formatı geçersiz.');
  const wordCount = Array.isArray(data.words) ? data.words.length : 0;
  const words = data.words.map(word => ({ ...word, clips: (Array.isArray(word.clips) ? word.clips : []).map(clip => ({
    ...clip,
    video_url: clip.video_url || (clip.video_key ? publicUrl(clip.video_key) : ''),
    captions_url: clip.captions_url || (clip.captions_key ? publicUrl(clip.captions_key) : ''),
  })) }));
  return { ...data, words, category: data.category || category, unit: String(data.unit || unit), word_count: Number(data.word_count || wordCount), expected_word_count: 20, complete: data.complete ?? wordCount === 20, sourceKey: key };
}

export async function listUnits() {
  if (!r2Configured()) throw new Error('R2 ayarları eksik. .env dosyasını doldur.');
  const objects = [];
  let token;
  do {
    const result = await client.send(new ListObjectsV2Command({ Bucket: config.bucket, Prefix: config.catalogPrefix, MaxKeys: 1000, ContinuationToken: token }));
    objects.push(...(result.Contents || []));
    token = result.IsTruncated ? result.NextContinuationToken : undefined;
  } while (token);
  return objects.flatMap(item => {
    const match = new RegExp(`^${config.catalogPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^/]+)/unit-([^/]+)\\.json$`).exec(item.Key || '');
    return match ? [{ category: match[1], unit: match[2], key: item.Key, url: publicUrl(item.Key) }] : [];
  });
}

export function clipPlaybackWindow(clip) {
  const wordStart = Math.max(0, Number(clip.word_start ?? clip.start) || 0);
  // Old MP4 catalogs stored the word timestamp although audio began five seconds earlier.
  const legacy = Boolean(clip.video_key) && clip.playback_source !== 'youtube' && clip.clip_start == null;
  const start = Math.max(0, Number(clip.clip_start ?? (legacy ? wordStart - 5 : clip.start)) || 0);
  const end = Number(clip.clip_end ?? (legacy ? Math.max(Number(clip.end) || 0, wordStart + 9, start + 2) : clip.end));
  const offset = Number(clip.caption_offset ?? start);
  return { start, end: Number.isFinite(end) && end > start ? end : start + 14,
    captionOffset: Number.isFinite(offset) && offset >= 0 ? offset : start };
}

export function flattenReels(catalog) {
  return catalog.words.flatMap((word, wordIndex) => (Array.isArray(word.clips) ? word.clips : []).flatMap((clip, clipIndex) => {
    const youtubeVideoId = clip?.youtube_video_id || clip?.source_video_id;
    if (typeof youtubeVideoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(youtubeVideoId)) return [];
    const window = clipPlaybackWindow(clip);
    return [{
      id: clip.clip_id || `${word.word}-${wordIndex}-${clipIndex}`,
      word: word.word,
      turkish: word.turkish || '',
      type: word.type || word.part_of_speech || '',
      youtubeVideoId,
      videoUrl: `https://www.youtube.com/watch?v=${youtubeVideoId}`,
      captionsUrl: clip.captions_url || null,
      title: clip.title || `${word.word} in context`,
      ...window,
      unit: String(catalog.unit),
      examples: Array.isArray(word.examples) ? word.examples : [
        ...(word.sentence1 ? [{ en: word.sentence1, tr: word.translation1 || '' }] : []),
        ...(word.sentence2 ? [{ en: word.sentence2, tr: word.translation2 || '' }] : []),
      ],
    }];
  }));
}

export function buildReelFeed(catalog) {
  return catalog.words.flatMap((word, index) => {
    const videos = flattenReels({ ...catalog, words: [word] });
    if (videos.length) return videos;
    return [{
      id: `word-${word.slug || word.word || index}`, word: word.word,
      turkish: word.turkish || '', type: word.type || word.part_of_speech || '',
      unit: String(catalog.unit), videoUrl: null, captionsUrl: null, title: '', start: 0, end: 0,
      examples: Array.isArray(word.examples) ? word.examples : [
        ...(word.sentence1 ? [{ en: word.sentence1, tr: word.translation1 || '' }] : []),
        ...(word.sentence2 ? [{ en: word.sentence2, tr: word.translation2 || '' }] : []),
      ],
    }];
  });
}
