import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

const { Pool } = pg;
const root = join(new URL('.', import.meta.url).pathname.replace(/^\/(\w):/, '$1:'), '..');
const configPath = join(root, 'server', '.local.json');

export function dbConfig() {
  if (process.env.DATABASE_URL) return { connectionString: process.env.DATABASE_URL };
  if (!existsSync(configPath)) throw new Error('PostgreSQL hazır değil. Önce npm run db:setup çalıştır.');
  return JSON.parse(readFileSync(configPath, 'utf8'));
}

export function createPool() {
  return new Pool({ ...dbConfig(), max: 5, connectionTimeoutMillis: 5000 });
}

export async function ensureSchema(pool) {
  const schema = readFileSync(join(root, 'server', 'schema.sql'), 'utf8');
  await pool.query(schema);
}
