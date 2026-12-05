import './env.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const children = [];
const configPath = join(root, 'server', '.local.json');
const port = Number(process.env.PORT || 3001);
const base = `http://127.0.0.1:${port}`;

async function health() {
  try {
    const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(1000) });
    if (!response.ok) throw new Error('API hazır değil.');
    const data = await response.json();
    if (data.app !== 'swiply-english') throw new Error(`${port} portunda başka bir uygulama açık.`);
    return true;
  } catch (error) {
    if (error.message.includes('başka')) throw error;
    return false;
  }
}

function launch(args) {
  const child = spawn(process.execPath, args, { cwd: root, env: process.env, stdio: 'inherit', windowsHide: true });
  children.push(child);
  child.on('error', error => { console.error(error.message); stop(1); });
  return child;
}

function stop(code = 0) {
  for (const child of children) child.kill();
  process.exit(code);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

try {
  if (!await health()) {
    if (existsSync(configPath)) {
      const config = JSON.parse(readFileSync(configPath, 'utf8'));
      const pgCtl = join(config.bin, 'pg_ctl.exe');
      const status = spawnSync(pgCtl, ['-D', config.dataDir, 'status'], { windowsHide: true, encoding: 'utf8' });
      if (status.status !== 0) {
        const started = spawnSync(pgCtl, ['-D', config.dataDir, '-l', join(root, 'server', 'data', 'postgres.log'), '-w', 'start'], { windowsHide: true, stdio: 'ignore' });
        if (started.error || started.status !== 0) throw new Error(started.error?.message || started.stderr || 'PostgreSQL başlatılamadı.');
      }
    } else if (!process.env.DATABASE_URL) throw new Error('Önce npm run db:setup çalıştır.');
    const api = launch(['server/index.mjs']);
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      if (api.exitCode !== null) throw new Error('API başlatılamadı; yukarıdaki hata mesajını kontrol et.');
      if (await health()) { ready = true; break; }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    if (!ready) throw new Error('API bağlantısı zaman aşımına uğradı.');
  }
  console.log('Kelime API hazır. Katalog: R2 / Video: YouTube');
  const expo = launch(['node_modules/expo/bin/cli', 'start', '--lan', ...process.argv.slice(2)]);
  expo.on('exit', code => stop(code || 0));
} catch (error) {
  console.error(error.message);
  stop(1);
}
