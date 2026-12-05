export type StudyEvent = { id: string; start: number; end: number; category: string; unit: string; word: string; mode: 'video' | 'reading' };
export type StudyFilter = { from?: string; to?: string; category?: string; unit?: string };
export const categories = ['a1-a2', 'b1-b2', 'c1-c2'];
export function dayKey(time: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(time);
  const part = (name: string) => parts.find(p => p.type === name)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function shiftDay(day: string, count: number) {
  const date = new Date(`${day}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + count); return date.toISOString().slice(0, 10);
}
export function validateEvent(value: unknown, now = Date.now()): value is StudyEvent {
  if (!value || typeof value !== 'object') return false;
  const e = value as StudyEvent;
  return typeof e.id === 'string' && /^[\w-]{8,100}$/.test(e.id) && Number.isFinite(e.start) && Number.isFinite(e.end) && e.start >= Date.UTC(2026,0,1) && e.end <= now + 300000 && e.end > e.start && e.end - e.start <= 30000 && categories.includes(e.category) && /^\d{1,4}$/.test(e.unit) && typeof e.word === 'string' && e.word.trim().length > 0 && e.word.length <= 200 && ['video','reading'].includes(e.mode);
}
export function splitDays(event: StudyEvent, zone: string) {
  const result: { day: string; milliseconds: number }[] = [];
  let start = event.start;
  while (start < event.end) {
    const day = dayKey(start, zone);
    let end = event.end;
    if (dayKey(end - 1, zone) !== day) {
      let lo = start, hi = end;
      while (hi - lo > 1) { const middle = Math.floor((lo + hi) / 2); if (dayKey(middle, zone) === day) lo = middle; else hi = middle; }
      end = hi;
    }
    result.push({ day, milliseconds: end - start }); start = end;
  }
  return result;
}
export function buildStudyStats(events: StudyEvent[], zone: string, today: string, filter: StudyFilter = {}) {
  const unique = Array.from(new Map(events.map(e => [e.id, e])).values()).sort((a,b) => a.start-b.start || a.id.localeCompare(b.id));
  const dailyAll: Record<string, number> = {}, daily: Record<string, number> = {}, categoryTimes: Record<string, number> = {}, unitTimes: Record<string, number> = {};
  const words = new Set<string>(), videos = new Set<string>(), units = new Set<string>();
  let covered = 0, total = 0;
  for (const event of unique) {
    const start = Math.max(covered, event.start); covered = Math.max(covered, event.end);
    if (start >= event.end) continue;
    for (const part of splitDays({ ...event, start }, zone)) {
      dailyAll[part.day] = (dailyAll[part.day] || 0) + part.milliseconds;
      if ((filter.from && part.day < filter.from) || (filter.to && part.day > filter.to) || (filter.category && event.category !== filter.category) || (filter.unit && event.unit !== filter.unit)) continue;
      daily[part.day] = (daily[part.day] || 0) + part.milliseconds; total += part.milliseconds;
      categoryTimes[event.category] = (categoryTimes[event.category] || 0) + part.milliseconds;
      const unit = `${event.category}:${event.unit}`; units.add(unit); unitTimes[unit] = (unitTimes[unit] || 0) + part.milliseconds;
      const word = `${unit}:${event.word.toLowerCase()}`; words.add(word); if (event.mode === 'video') videos.add(word);
    }
  }
  const qualified = Object.keys(dailyAll).filter(day => dailyAll[day] >= 60000 && day <= today).sort();
  let longest = 0, run = 0, previous = '';
  for (const day of qualified) { run = previous && shiftDay(previous, 1) === day ? run + 1 : 1; longest = Math.max(longest,run); previous = day; }
  let current = 0, cursor = dailyAll[today] >= 60000 ? today : shiftDay(today,-1);
  const days = new Set(qualified); while (days.has(cursor)) { current++; cursor = shiftDay(cursor,-1); }
  const activeDays = Object.keys(daily).length;
  return { totalMs: total, activeDays, averageMs: activeDays ? total/activeDays : 0, wordCount: words.size, videoWordCount: videos.size, unitCount: units.size, currentStreak: current, longestStreak: longest, daily, dailyAll, categoryTimes, unitTimes, goalDays: Object.values(daily).filter(ms => ms>=300000).length };
}
export type StudyStats = ReturnType<typeof buildStudyStats>;
export function streakForDays(values:string[],today:string){
  const days=new Set(values.filter(day=>day<=today));let current=0,longest=0,run=0,previous='';
  for(const day of [...days].sort()){run=previous&&shiftDay(previous,1)===day?run+1:1;longest=Math.max(longest,run);previous=day;}
  let cursor=days.has(today)?today:shiftDay(today,-1);while(days.has(cursor)){current++;cursor=shiftDay(cursor,-1);}
  return {current,longest};
}
export function elapsedStudy(previous: number, now: number, enabled: boolean) { const delta = now - previous; return enabled && delta > 0 && delta <= 2500 ? delta : 0; }
export function createStudyEvent(start: number, duration: number, context: Pick<StudyEvent,'category'|'unit'|'word'|'mode'>, nonce: string): StudyEvent | null {
  const milliseconds=Math.round(duration);
  if(milliseconds<1||milliseconds>30000)return null;
  const timestamp=Math.round(start);
  return {...context,id:`evt-${timestamp}-${nonce}`,start:timestamp,end:timestamp+milliseconds};
}
