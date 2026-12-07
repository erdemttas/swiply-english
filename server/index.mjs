import { createServer } from 'node:http';
import './env.mjs';
import { createPool, ensureSchema } from './db.mjs';
import { syncCatalog } from './catalog-store.mjs';
import { buildReelFeed, deleteProfileAvatar, getUnitCatalog, listUnits, r2Configured, uploadProfileAvatar } from './r2.mjs';
import { authenticate, signIn, signOut, httpError } from './accounts.mjs';
import { insertStudyEvents, getStudyStats } from './study-store.mjs';
import { getEntitlement, publicBillingConfig, verifyGooglePurchase } from './subscriptions.mjs';
import { signInWithGoogle } from './google-auth.mjs';
import { requestPasswordReset, resetPassword, verifyPasswordResetCode } from './password-reset.mjs';
import { getReelActionStats, reelActionKey, setReelAction } from './reel-actions.mjs';
import { dayKey } from '../src/studyMath.ts';
import { legalPage } from './legal.mjs';

const pool = createPool();
await ensureSchema(pool);
const port = Number(process.env.PORT || 3001);
const attempts = new Map();

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function sendHtml(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
  res.end(body);
}

async function readBody(req, maxBytes = 2 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('İstek boyutu çok büyük.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (req.method === 'GET' && url.pathname === '/privacy') return sendHtml(res, 200, legalPage('privacy'));
    if (req.method === 'GET' && url.pathname === '/privacy-policy') return sendHtml(res, 200, legalPage('privacy'));
    if (req.method === 'GET' && url.pathname === '/terms') return sendHtml(res, 200, legalPage('terms'));
    if (req.method === 'GET' && url.pathname === '/account-delete') return sendHtml(res, 200, legalPage('delete'));
    if (url.pathname === '/health') return send(res, 200, { ok: true, app: 'swiply-english', r2: r2Configured(), database: true });
    if (['/api/auth/login','/api/auth/register','/api/auth/google','/api/auth/forgot-password','/api/auth/verify-reset-code','/api/auth/reset-password'].includes(url.pathname) && req.method === 'POST') {
      const address = req.socket.remoteAddress;
      const now = Date.now();
      for (const [key,value] of attempts) if (value.until < now) attempts.delete(key);
      const entry = attempts.get(address) || { count: 0, until: now + 900000 };
      if (++entry.count > 30) throw httpError(429, 'Çok fazla deneme. 15 dakika sonra tekrar dene.');
      attempts.set(address, entry);
      const body = await readBody(req, url.pathname.includes('reset-password') || url.pathname.includes('forgot-password') ? 8192 : 4096);
      if (url.pathname === '/api/auth/google') return send(res,200,await signInWithGoogle(pool,body.idToken,body));
      if (url.pathname === '/api/auth/forgot-password') return send(res,200,await requestPasswordReset(pool,body.email));
      if (url.pathname === '/api/auth/verify-reset-code') return send(res,200,await verifyPasswordResetCode(pool,body.token));
      if (url.pathname === '/api/auth/reset-password') return send(res,200,await resetPassword(pool,body.token,body.password));
      return send(res,200,await signIn(pool,body,url.pathname.endsWith('/register')));
    }
    if (url.pathname === '/api/auth/me' && req.method === 'GET') return send(res,200,{ user: await authenticate(pool,req) });
    if (url.pathname === '/api/auth/logout' && req.method === 'POST') { await signOut(pool,req); return send(res,200,{ok:true}); }
    if (url.pathname === '/api/billing/config' && req.method === 'GET') return send(res,200,publicBillingConfig());
    if (url.pathname === '/api/entitlement' && req.method === 'GET') {
      const user = await authenticate(pool,req);
      return send(res,200,await getEntitlement(pool,user.id));
    }
    if (url.pathname === '/api/billing/google/verify' && req.method === 'POST') {
      const user = await authenticate(pool,req);
      const body = await readBody(req, 16 * 1024);
      return send(res,200,await verifyGooglePurchase(pool,user.id,body.purchaseToken));
    }
    if (url.pathname === '/api/account/delete' && req.method === 'POST') {
      const user = await authenticate(pool,req);
      const body = await readBody(req, 4096);
      if (body.confirmation !== 'DELETE') throw httpError(400, 'Hesap silme onayı geçersiz.');
      await deleteProfileAvatar({ profileId: user.id });
      await pool.query('DELETE FROM app_users WHERE id=$1',[user.id]);
      return send(res,200,{ok:true,subscriptionNote:'Google Play aboneliği mağaza hesabından ayrıca iptal edilmelidir.'});
    }
    if(url.pathname==='/api/visits'&&req.method==='POST'){
      const user=await authenticate(pool,req),body=await readBody(req,20000);
      const days=body.days;
      if(!Array.isArray(days)||days.length>200||days.some(day=>typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||day<'2026-01-01'||day>dayKey(Date.now()+86400000,'UTC')))throw httpError(400,'Giriş günleri geçersiz.');
      await pool.query('INSERT INTO account_visit_days(user_id,local_day) SELECT $1,UNNEST($2::date[]) ON CONFLICT DO NOTHING',[user.id,days]);
      const result=await pool.query("SELECT TO_CHAR(local_day,'YYYY-MM-DD') AS day FROM account_visit_days WHERE user_id=$1 ORDER BY local_day",[user.id]);
      return send(res,200,{days:result.rows.map(row=>row.day)});
    }
    if (url.pathname === '/api/activity' && req.method === 'POST') {
      const user = await authenticate(pool,req);
      return send(res,200,{ accepted: await insertStudyEvents(pool,user.id,(await readBody(req)).events) });
    }
    if (url.pathname === '/api/statistics' && req.method === 'GET') {
      const user = await authenticate(pool,req);
      return send(res,200,await getStudyStats(pool,user.id,url.searchParams.get('zone') || 'Europe/Istanbul',Object.fromEntries(['from','to','category','unit'].map(k=>[k,url.searchParams.get(k)||undefined]))));
    }
    if (url.pathname === '/api/units' && req.method === 'GET') return send(res, 200, { units: await listUnits() });
    if (url.pathname === '/api/catalog' && req.method === 'GET') return send(res, 200, await getUnitCatalog(url.searchParams.get('category') || 'a1-a2', url.searchParams.get('unit') || '1'));
    if (url.pathname === '/api/profile/avatar' && req.method === 'POST') {
      const user = await authenticate(pool,req);
      if (!r2Configured()) return send(res, 503, { error: 'Profil fotoğrafı yükleme şu anda kullanılamıyor.' });
      const body = await readBody(req, 8 * 1024 * 1024);
      const result = await uploadProfileAvatar({ profileId: user.id, base64: body.base64, contentType: body.mimeType });
      result.url += `?v=${Date.now()}`;
      await pool.query('UPDATE app_users SET avatar_url=$1 WHERE id=$2',[result.url,user.id]);
      return send(res, 200, result);
    }
    if (url.pathname === '/api/reel-actions' && req.method === 'GET') {
      const user = await authenticate(pool, req);
      const keys = url.searchParams.getAll('key');
      return send(res, 200, { actions: await getReelActionStats(pool, keys, user.id) });
    }
    if (url.pathname === '/api/reel-actions' && req.method === 'POST') {
      const user = await authenticate(pool, req);
      return send(res, 200, { action: await setReelAction(pool, user.id, await readBody(req, 4096)) });
    }
    if (url.pathname === '/api/reels' && req.method === 'GET') {
      const category = url.searchParams.get('category') || 'a1-a2';
      if (!['a1-a2', 'b1-b2', 'c1-c2'].includes(category)) return send(res, 400, { error: 'Geçersiz kategori.' });
      if (!r2Configured()) return send(res, 503, { error: 'Videolar şu anda kullanılamıyor. Lütfen daha sonra tekrar dene.' });
      const units = (await listUnits()).filter(item => item.category === category).sort((a, b) => a.unit.localeCompare(b.unit, undefined, { numeric: true }));
      const unit = url.searchParams.get('unit') || units[0]?.unit;
      if (!unit) return send(res, 200, { category, unit: '1', reels: [], wordCount: 0, nextUnit: null });
      const position = units.findIndex(item => item.unit === unit);
      if (position < 0) return send(res, 404, { error: 'Bu ünite henüz bulunmuyor.' });
      const catalog = await getUnitCatalog(category, unit);
      const feed = buildReelFeed(catalog);
      const keys = feed.map(item => reelActionKey({ category, unit: item.unit, word: item.word, id: item.id }));
      const actionStats = await getReelActionStats(pool, keys);
      return send(res, 200, {
        category,
        unit,
        wordCount: catalog.words.length,
        reels: feed.map(item => ({ ...item, ...actionStats[reelActionKey({ category, unit: item.unit, word: item.word, id: item.id })] })),
        nextUnit: units[position + 1]?.unit || null,
      });
    }
    if (url.pathname === '/api/sync' && req.method === 'POST') {
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return send(res, 403, { error: 'Bu işlem yalnızca sunucuda yapılabilir.' });
      const body = await readBody(req);
      const catalog = await getUnitCatalog(body.category || 'a1-a2', String(body.unit || '1'));
      return send(res, 200, { synced: true, catalogId: await syncCatalog(pool, catalog), category: catalog.category, unit: catalog.unit });
    }
    return send(res, 404, { error: 'Endpoint bulunamadı.' });
  } catch (error) {
    console.error('Backend:', error?.message || error);
    return send(res, error.status || 500, { error: error.status ? error.message : 'Sunucu hatası. Lütfen tekrar dene.', ...(error.code ? { code: error.code } : {}) });
  }
});

server.listen(port, process.env.BIND_HOST || '0.0.0.0', () => console.log(`Swiply backend hazır: http://127.0.0.1:${server.address().port}`));
process.on('SIGINT', async () => { server.close(); await pool.end(); process.exit(0); });
process.on('SIGTERM', async () => { server.close(); await pool.end(); process.exit(0); });
