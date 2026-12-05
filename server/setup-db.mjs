import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { ensureSchema } from './db.mjs';

const root = join(new URL('.', import.meta.url).pathname.replace(/^\/(\w):/, '$1:'), '..');
const serverDir = join(root, 'server');
const dataDir = join(serverDir, 'data', 'postgres');
const configPath = join(serverDir, '.local.json');
const existing = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
const port = existing.port || 55433;
const database = existing.database || 'swiply_reels';
const user = existing.user || 'swiply_reels';
const password = existing.password || randomBytes(32).toString('hex');

function findBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const base = process.env.ProgramFiles || 'C:/Program Files';
  const rootPath = join(base, 'PostgreSQL');
  const versions = existsSync(rootPath) ? readdirSync(rootPath).sort().reverse() : [];
  const version = versions.find(item => existsSync(join(rootPath, item, 'bin', 'initdb.exe')));
  if (!version) throw new Error('PostgreSQL 17 bulunamadı.');
  return join(rootPath, version, 'bin');
}

function run(bin, command, args) {
  const result = spawnSync(join(bin, command), args, { windowsHide: true, encoding: 'utf8' });
  if (result.error || result.status !== 0) throw new Error(result.error?.message || result.stderr || result.stdout);
}

const bin = findBin();
mkdirSync(join(serverDir, 'data'), { recursive: true });
if (!existsSync(join(dataDir, 'PG_VERSION'))) {
  run(bin, 'initdb.exe', ['-D', dataDir, '-U', 'postgres', '--encoding=UTF8', '--locale=C', '--auth=trust']);
  writeFileSync(join(dataDir, 'postgresql.auto.conf'), `listen_addresses = '127.0.0.1'\nport = ${port}\n`, 'utf8');
}
const status = spawnSync(join(bin, 'pg_ctl.exe'), ['-D', dataDir, 'status'], { windowsHide: true, encoding: 'utf8' });
if (status.status !== 0) run(bin, 'pg_ctl.exe', ['-D', dataDir, '-l', join(serverDir, 'data', 'postgres.log'), '-w', 'start']);

const admin = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres', connectionTimeoutMillis: 5000 });
await admin.connect();
try {
  const role = await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [user]);
  if (!role.rowCount) await admin.query(`CREATE ROLE "${user}" LOGIN PASSWORD '${password}'`);
  const db = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [database]);
  if (!db.rowCount) await admin.query(`CREATE DATABASE "${database}" OWNER "${user}"`);
} finally {
  await admin.end();
}

writeFileSync(configPath, JSON.stringify({ host: '127.0.0.1', port, database, user, password, bin, dataDir }, null, 2), { mode: 0o600 });
const pool = new pg.Pool({ host: '127.0.0.1', port, database, user, password });
await ensureSchema(pool);
await pool.end();
console.log(`Yeni PostgreSQL hazır: ${database} / port ${port}`);
