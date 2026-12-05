export type CaptionWord = { text: string; target: boolean; start: number; end: number };
export type CaptionCue = { start: number; end: number; english: string; turkish: string; words: CaptionWord[] };

export function normalizeCaptions(data: unknown): CaptionCue[] {
  if (!data || typeof data !== 'object' || !('cues' in data) || !Array.isArray(data.cues)) return [];
  return data.cues.flatMap(cue => {
    if (!cue || typeof cue !== 'object') return [];
    const start = Number(cue.start);
    const end = Number(cue.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return [];
    return [{ start, end,
      english: typeof cue.english === 'string' ? cue.english : '',
      turkish: typeof cue.turkish === 'string' ? cue.turkish : '',
      words: Array.isArray(cue.words) ? cue.words.flatMap((word: unknown) => {
        if (!word || typeof word !== 'object' || !('text' in word) || typeof word.text !== 'string') return [];
        return [{ text: word.text, target: 'target' in word && word.target === true,
          start: Number('start' in word ? word.start : start), end: Number('end' in word ? word.end : end) }];
      }) : [],
    }];
  }).sort((a, b) => a.start - b.start);
}

// These timestamps are relative to the exported clip, not the original source video.
export function captionAtTime(cues: CaptionCue[], time: number): CaptionCue | undefined {
  if (!Number.isFinite(time) || time < 0) return undefined;
  let low = 0;
  let high = cues.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (cues[mid].start <= time) low = mid + 1;
    else high = mid - 1;
  }
  const cue = cues[high];
  return cue && time < cue.end ? cue : undefined;
}

export type SubtitleLanguage = 'en' | 'tr' | 'both';
export function captionLines(cue: CaptionCue | undefined, language: SubtitleLanguage) {
  return { english: language !== 'tr' ? cue?.english || '' : '', turkish: language !== 'en' ? cue?.turkish || '' : '' };
}
