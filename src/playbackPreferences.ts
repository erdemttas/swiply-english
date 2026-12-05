import type { SubtitleLanguage } from './captions';

export type PlaybackPreferences = { subtitles: SubtitleLanguage; layout: 'fill' | 'blur' };
export const defaultPreferences: PlaybackPreferences = { subtitles: 'both', layout: 'fill' };

export function normalizePreferences(value: unknown): PlaybackPreferences {
  if (!value || typeof value !== 'object') return { ...defaultPreferences };
  const subtitles = 'subtitles' in value && ['en', 'tr', 'both'].includes(String(value.subtitles)) ? value.subtitles as SubtitleLanguage : defaultPreferences.subtitles;
  const layout = 'layout' in value && value.layout === 'blur' ? 'blur' : 'fill';
  return { subtitles, layout };
}

export function fitVideoFrame(width: number, height: number, videoWidth = 16, videoHeight = 9) {
  if (width <= 0 || height <= 0 || videoWidth <= 0 || videoHeight <= 0) return { width: 0, height: 0, left: 0, top: 0 };
  const scale = Math.min(width / videoWidth, height / videoHeight);
  const fittedWidth = videoWidth * scale;
  const fittedHeight = videoHeight * scale;
  return { width: fittedWidth, height: fittedHeight, left: (width - fittedWidth) / 2, top: (height - fittedHeight) / 2 };
}
