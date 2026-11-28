import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { createPoolArtifacts, readPoolCatalog, validatePoolCatalog } from './lib/pool-data.mjs';
import { generatePoolData } from './generate-pool-data.mjs';

const fixture = () => ({
  schemaVersion: 1, id: 'special_test_1', category: 'character', poolType: 'special',
  name: '测试池', featuredItemId: 'featured', timezone: 8,
  display: { featuredImage: '', rotation: [{ name: '测试干员', times: 1 }] },
  items: [{ id: 'featured', name: '测试干员', rarity: 6 }, { id: 'other', name: '其他干员', rarity: 5 }],
});

test('the catalog resolves featured items by id and produces deterministic artifacts', async () => {
  const catalog = await readPoolCatalog(fileURLToPath(new URL('../data/pools', import.meta.url)));
  const result = createPoolArtifacts(catalog);
  assert.equal(result.desktop.size, catalog.length);
  assert.deepEqual(createPoolArtifacts([...catalog].reverse()), result);
  for (const pool of catalog) {
    const desktop = JSON.parse(result.desktop.get(`${pool.id}.json`)).data;
    assert.equal(desktop.pool.up6_name, pool.items.find(item => item.id === pool.featuredItemId).name);
    assert.deepEqual(desktop.pool.all, pool.items);
    assert.equal(desktop.timezone, pool.timezone);
  }
});

for (const [name, mutate, message] of [
  ['missing featured item', pool => { pool.featuredItemId = 'missing'; }, /featuredItemId/],
  ['non-six-star featured item', pool => { pool.featuredItemId = 'other'; }, /six-star/],
  ['missing UP declaration', pool => { pool.featuredItemId = null; }, /required/],
  ['wrong category', pool => { pool.category = 'weapon'; }, /poolType/],
  ['duplicate item', pool => { pool.items.push({ ...pool.items[0] }); }, /duplicate item/],
  ['unsafe id', pool => { pool.id = '../escape'; }, /invalid id/],
  ['unknown field', pool => { pool.featuredName = 'manual duplicate'; }, /unknown field/],
  ['invalid display data', pool => { pool.display.rotation[0].times = 0; }, /invalid times/],
]) {
  test(`rejects ${name} before emitting any data`, () => {
    const pool = fixture();
    mutate(pool);
    assert.throws(() => createPoolArtifacts([pool]), message);
  });
}

test('rejects duplicate pool ids and unsupported schemas', () => {
  assert.throws(() => validatePoolCatalog([fixture(), fixture()]), /duplicate id/);
  assert.throws(() => validatePoolCatalog([{ ...fixture(), schemaVersion: 2 }]), /schemaVersion/);
});

test('allows a non-UP character pool without incorrectly assigning a featured item', () => {
  const pool = { ...fixture(), id: 'standard_test_1', poolType: 'standard', featuredItemId: null };
  assert.equal(JSON.parse(createPoolArtifacts([pool]).desktop.get('standard_test_1.json')).data.pool.up6_name, '');
});

test('one new source updates both consumers; stale output is detected and removed without touching images', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'efgacha-pools-'));
  try {
    const sources = path.join(root, 'data/pools');
    await mkdir(sources, { recursive: true });
    const first = fixture();
    await writeFile(path.join(sources, `${first.id}.json`), JSON.stringify(first));
    await generatePoolData({ root });
    await generatePoolData({ root, check: true });

    const second = { ...fixture(), id: 'weponbox_test_2', category: 'weapon', poolType: 'weapon' };
    await writeFile(path.join(sources, `${second.id}.json`), JSON.stringify(second));
    await assert.rejects(generatePoolData({ root, check: true }), /missing or stale/);
    await generatePoolData({ root });
    const api = await import(pathToFileURL(path.join(root, 'apps/api/src/generated/pool-catalog.ts')).href);
    const desktopFile = path.join(root, `apps/desktop/public/data/pools/${second.id}.json`);
    const desktop = JSON.parse(await readFile(desktopFile, 'utf8'));
    assert.equal(api.getBundledPoolConfig(second.id).pool.up6_name, desktop.data.pool.up6_name);
    assert.equal(api.getBundledPoolConfig(second.id).pool.pool_gacha_type, 'weapon');
    assert.equal(api.getBundledPoolConfig('__proto__'), null);
    assert.equal(api.getBundledPoolConfig('missing_pool'), null);

    const imageFile = path.join(root, `apps/desktop/public/content/${first.id}/up6_image.png`);
    await mkdir(path.dirname(imageFile), { recursive: true });
    await writeFile(imageFile, 'image fixture');
    await unlink(path.join(sources, `${first.id}.json`));
    await assert.rejects(generatePoolData({ root, check: true }), /stale/);
    const result = await generatePoolData({ root });
    assert.equal(result.removed, 1);
    assert.equal(await readFile(imageFile, 'utf8'), 'image fixture');
    await generatePoolData({ root, check: true });

    const beforeInvalidChange = await readFile(desktopFile, 'utf8');
    second.featuredItemId = 'missing';
    await writeFile(path.join(sources, `${second.id}.json`), JSON.stringify(second));
    await assert.rejects(generatePoolData({ root }), /featuredItemId/);
    assert.equal(await readFile(desktopFile, 'utf8'), beforeInvalidChange);
  } finally {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('efgacha-pools-'));
    await rm(root, { recursive: true, force: true });
  }
});
