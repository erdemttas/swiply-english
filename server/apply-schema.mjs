import { createPool, ensureSchema } from './db.mjs';

const pool = createPool();
await ensureSchema(pool);
await pool.end();
console.log('PostgreSQL şeması hazır.');
