import './env.mjs';
import { createPool, ensureSchema } from './db.mjs';
import { listUnits, getUnitCatalog, flattenReels } from './r2.mjs';
import { syncCatalog } from './catalog-store.mjs';

const pool = createPool();
try {
  await ensureSchema(pool);
  const units = await listUnits();
  let words = 0;
  let videos = 0;
  for (const unit of units) {
    const catalog = await getUnitCatalog(unit.category, unit.unit);
    await syncCatalog(pool, catalog);
    words += catalog.words.length;
    videos += flattenReels(catalog).length;
  }
  console.log(JSON.stringify({ synced: true, units: units.length, words, videos }));
} finally { await pool.end(); }
