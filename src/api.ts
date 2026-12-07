import Constants from 'expo-constants';

export type Reel = {
  id: string;
  word: string;
  turkish: string;
  type: string;
  videoUrl: string | null;
  youtubeVideoId?: string | null;
  captionsUrl: string | null;
  title: string;
  start: number;
  end: number;
  captionOffset?: number;
  unit?: string;
  examples?: { en: string; tr: string }[];
  likeCount?: number;
  saveCount?: number;
  variants?: Reel[];
};

export function apiUrl() {
  const configured = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
  const host = (Constants.expoConfig?.hostUri || '127.0.0.1').split(':')[0];
  if (configured) {
    const url = new URL(configured);
    if (__DEV__ && ['127.0.0.1', 'localhost'].includes(url.hostname) && host !== '127.0.0.1') url.hostname = host;
    return url.toString().replace(/\/$/, '');
  }
  return `http://${host}:3001`;
}

export async function uploadProfileAvatar(profileId: string, base64: string, mimeType = 'image/jpeg') {
  const response = await fetch(`${apiUrl()}/api/profile/avatar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileId, base64, mimeType }),
  });
  const data = await response.json();
  if (!response.ok || typeof data.url !== 'string') throw new Error(data.error || 'Profil fotoğrafı yüklenemedi.');
  return { url: data.url as string };
}

export type ReelPage = { reels: Reel[]; unit: string; nextUnit: string | null; wordCount: number };

export async function loadReelUnits(category: string, signal?: AbortSignal): Promise<string[]> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) controller.abort();
  const timer = setTimeout(cancel, 20000);
  try {
    const response = await fetch(`${apiUrl()}/api/units`, { signal: controller.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Üniteler yüklenemedi.');
    if (!Array.isArray(data.units)) throw new Error('Ünite listesi alınamadı.');
    const units = data.units.flatMap((item: { category?: unknown; unit?: unknown } | null) =>
      item?.category === category && ['string', 'number'].includes(typeof item.unit) && String(item.unit).trim()
        ? [String(item.unit)] : []);
    return [...new Set<string>(units)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  } catch (error) {
    if (signal?.aborted) throw error;
    if (controller.signal.aborted) throw new Error('Ünite listesi zaman aşımına uğradı. Tekrar dene.');
    throw error instanceof Error && error.message !== 'Network request failed' ? error : new Error('Üniteler yüklenemedi. Bağlantını kontrol edip tekrar dene.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function loadReelPage(category: string, unit?: string, signal?: AbortSignal): Promise<ReelPage> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) controller.abort();
  const timer = setTimeout(cancel, 20000);
  try {
    const query = new URLSearchParams({ category });
    if (unit) query.set('unit', unit);
    const response = await fetch(`${apiUrl()}/api/reels?${query}`, { signal: controller.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Videolar yüklenemedi. Lütfen tekrar dene.');
    return { reels: Array.isArray(data.reels) ? data.reels : [], unit: String(data.unit || '1'), nextUnit: data.nextUnit || null, wordCount: Number(data.wordCount || 0) };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (controller.signal.aborted) throw new Error('Bağlantı zaman aşımına uğradı. Tekrar dene.');
    throw error instanceof Error && error.message !== 'Network request failed' ? error : new Error('Video sunucusuna bağlanılamadı. Bağlantını kontrol edip tekrar dene.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
