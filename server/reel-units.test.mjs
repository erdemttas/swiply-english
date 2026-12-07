import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the mobile API with a mocked transport, without loading native Expo modules.
const source = readFileSync(new URL('../src/api.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;

function client(fetch) {
  const context = {
    exports: {},
    require: name => {
      assert.equal(name, 'expo-constants');
      return { __esModule: true, default: { expoConfig: {} } };
    },
    process: { env: { EXPO_PUBLIC_API_URL: 'https://api.example' } },
    __DEV__: false,
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout, fetch,
  };
  vm.runInNewContext(compiled, context);
  return context.exports;
}

test('unit picker lists only real units in the chosen category, deduplicated in numeric order', async () => {
  const api = client(async url => {
    assert.equal(url, 'https://api.example/api/units');
    return { ok: true, json: async () => ({ units: [
      { category: 'a1-a2', unit: '10' }, { category: 'b1-b2', unit: '3' },
      { category: 'a1-a2', unit: '2' }, { category: 'a1-a2', unit: '1' },
      { category: 'a1-a2', unit: '2' }, { category: 'a1-a2', unit: '' }, null,
    ] }) };
  });
  assert.deepEqual(Array.from(await api.loadReelUnits('a1-a2')), ['1', '2', '10']);
});

test('jumping to a unit requests that exact unit and retains the next-unit cursor', async () => {
  const api = client(async url => {
    const query = new URL(url).searchParams;
    assert.equal(query.get('category'), 'b1-b2');
    assert.equal(query.get('unit'), '12');
    return { ok: true, json: async () => ({ unit: '12', nextUnit: '13', wordCount: 20, reels: [{ id: 'clip', unit: '12' }] }) };
  });
  const page = await api.loadReelPage('b1-b2', '12');
  assert.equal(page.unit, '12');
  assert.equal(page.reels[0].unit, '12');
  assert.equal(page.nextUnit, '13');
});

test('unit list failures are surfaced instead of fabricating selectable units', async () => {
  const api = client(async () => ({ ok: false, json: async () => ({ error: 'Liste kullanılamıyor.' }) }));
  await assert.rejects(api.loadReelUnits('a1-a2'), /Liste kullanılamıyor/);
});

test('closing the picker aborts its pending unit request', async () => {
  const controller = new AbortController();
  let aborted = false;
  const api = client((_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => { aborted = true; reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
  }));
  const pending = api.loadReelUnits('a1-a2', controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(aborted, true);
});
