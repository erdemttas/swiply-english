import { validateEvent, buildStudyStats, dayKey } from '../src/studyMath.ts';
import { httpError } from './accounts.mjs';
export async function insertStudyEvents(pool, userId, events) {
  if (!Array.isArray(events) || events.length > 200 || events.some(e=>!validateEvent(e))) throw httpError(400,'Çalışma kayıtları geçersiz.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const e of events) await client.query('INSERT INTO study_events(user_id,event_id,started_at,ended_at,category,unit,word,mode) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(user_id,event_id) DO NOTHING', [userId,e.id,new Date(e.start),new Date(e.end),e.category,e.unit,e.word,e.mode]);
    await client.query('COMMIT');
  } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  return events.map(e=>e.id);
}
export async function getStudyStats(pool, userId, zone, filter) {
  try { new Intl.DateTimeFormat('en',{timeZone:zone}).format(); } catch { throw httpError(400,'Saat dilimi geçersiz.'); }
  for(const value of [filter.from,filter.to]) if(value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value)) throw httpError(400,'Tarih geçersiz.');
  if(filter.from && filter.to && filter.from>filter.to) throw httpError(400,'Başlangıç tarihi bitişten sonra olamaz.');
  const result = await pool.query('SELECT event_id AS id,started_at,ended_at,category,unit,word,mode FROM study_events WHERE user_id=$1 ORDER BY started_at', [userId]);
  const events = result.rows.map(e=>({id:e.id,start:new Date(e.started_at).getTime(),end:new Date(e.ended_at).getTime(),category:e.category,unit:e.unit,word:e.word,mode:e.mode}));
  return { ...buildStudyStats(events,zone,dayKey(Date.now(),zone),filter), events };
}
