import { httpError } from './accounts.mjs';

const ACTIONS = ['liked', 'saved'];

export function reelActionKey({ category, unit, word, id }) {
  const values = [category, unit, word, id].map(value => String(value ?? '').trim());
  if (values.some(value => !value) || values.some(value => value.length > 160)) throw httpError(400, 'Reels anahtarı geçersiz.');
  return values.join(':');
}

function validateKeys(keys) {
  if (!Array.isArray(keys) || keys.length > 100 || keys.some(key => typeof key !== 'string' || key.length < 3 || key.length > 500)) {
    throw httpError(400, 'Reels anahtarları geçersiz.');
  }
  return [...new Set(keys)];
}

function emptyStats() {
  return { liked: false, saved: false, likeCount: 0, saveCount: 0 };
}

export async function getReelActionStats(pool, keys, userId = null) {
  const normalizedKeys = validateKeys(keys);
  const actions = Object.fromEntries(normalizedKeys.map(key => [key, emptyStats()]));
  if (!normalizedKeys.length) return actions;

  const counts = await pool.query(
    `SELECT reel_key, action, COUNT(*)::int AS count
       FROM reel_actions
      WHERE reel_key = ANY($1::text[])
      GROUP BY reel_key, action`,
    [normalizedKeys],
  );
  for (const row of counts.rows) {
    const stats = actions[row.reel_key];
    if (!stats) continue;
    if (row.action === 'liked') stats.likeCount = row.count;
    if (row.action === 'saved') stats.saveCount = row.count;
  }

  if (userId) {
    const mine = await pool.query(
      `SELECT reel_key, action
         FROM reel_actions
        WHERE user_id=$1 AND reel_key = ANY($2::text[])`,
      [userId, normalizedKeys],
    );
    for (const row of mine.rows) {
      if (actions[row.reel_key] && ACTIONS.includes(row.action)) actions[row.reel_key][row.action] = true;
    }
  }
  return actions;
}

export async function setReelAction(pool, userId, body) {
  const key = body?.key;
  const action = body?.action;
  const enabled = body?.enabled;
  if (typeof key !== 'string' || key.length < 3 || key.length > 500 || !ACTIONS.includes(action) || typeof enabled !== 'boolean') {
    throw httpError(400, 'Reels işlemi geçersiz.');
  }
  if (enabled) {
    await pool.query(
      `INSERT INTO reel_actions(user_id,reel_key,action)
       VALUES($1,$2,$3)
       ON CONFLICT (user_id,reel_key,action) DO NOTHING`,
      [userId, key, action],
    );
  } else {
    await pool.query('DELETE FROM reel_actions WHERE user_id=$1 AND reel_key=$2 AND action=$3', [userId, key, action]);
  }
  return (await getReelActionStats(pool, [key], userId))[key];
}
