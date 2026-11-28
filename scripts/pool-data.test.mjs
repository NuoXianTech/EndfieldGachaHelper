import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { createPoolArtifacts, readPoolCatalog, validatePoolCatalog, getFeaturedItemIds, poolContentToSource } from './lib/pool-data.mjs';
import poolData from '@efgachahelper/pool-data';
import { generatePoolData } from './generate-pool-data.mjs';
import { updatePoolData } from './update-pool-data.mjs';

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
    const featuredIds = getFeaturedItemIds(pool);
    assert.equal(desktop.pool.up6_name, pool.items.find(item => item.id === featuredIds[0])?.name ?? '');
    assert.deepEqual(poolData.parsePoolContent({ code: 0, data: desktop }).pool.up6_ids, featuredIds);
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

test('multiple UP items, rerun versions, and Chinese display data survive normalization and generation', () => {
  const response = { code: 0, data: { timezone: 8, pool: {
    pool_gacha_type: 'char', pool_type: 'extra', pool_name: '联合寻访', version_num: '2',
    up6_name: '甲', up6_image: '', up6_avatar: 'https://example.com/avatar.png',
    all: [{ id: 'chr_one', name: '甲', rarity: 6 }, { id: 'chr_two', name: '乙', rarity: 6 }],
    rotate_list: [{ name: '甲', times: 3, image: 'https://example.com/rotation.png' }],
    rotate_reward_item_list: ['甲的信物', '乙的信物'], once_reward_name: '调用凭证', rotate_reward_name: '信物补给', hard_guarantee_char_list: [],
  } } };
  const entry = poolContentToSource('joint_fixture', response, poolData.parsePoolContent(response));
  assert.deepEqual(entry.featuredItemIds, ['chr_one', 'chr_two']);
  assert.equal(Object.hasOwn(entry, 'featuredItemId'), false);
  const generated = JSON.parse(createPoolArtifacts([entry]).desktop.get('joint_fixture.json'));
  assert.deepEqual(generated.data, response.data);
  assert.deepEqual(poolData.parsePoolContent(generated).pool.up6_ids, entry.featuredItemIds);
  assert.throws(() => validatePoolCatalog([{ ...entry, featuredItemId: 'chr_one' }]), /either/);
  assert.throws(() => validatePoolCatalog([{ ...entry, featuredItemIds: ['chr_one', 'chr_one'] }]), /duplicate/);
  assert.throws(() => validatePoolCatalog([{ ...entry, featuredItemIds: ['chr_one', 'missing'] }]), /six-star/);

  const rerun = { ...fixture(), id: 'rerun_chr_fixture', poolType: 'rerun', versionNum: '3' };
  const output = JSON.parse(createPoolArtifacts([rerun]).desktop.get(`${rerun.id}.json`));
  assert.equal(output.data.pool.pool_type, 'rerun');
  assert.equal(output.data.pool.version_num, '3');
  const weapon = { ...rerun, id: 'rerun_wpn_fixture', category: 'weapon' };
  assert.equal(JSON.parse(createPoolArtifacts([weapon]).desktop.get(`${weapon.id}.json`)).data.pool.pool_type, 'rerun');
});

test('official refresh preserves unavailable snapshots, imports banners, and is repeatable', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'efgacha-pools-'));
  try {
    const directory = path.join(root, 'data/pools');
    await mkdir(directory, { recursive: true });
    const old = JSON.stringify(fixture(), null, 2) + '\n';
    await writeFile(path.join(directory, 'special_test_1.json'), old);
    const fetcher = async url => {
      const id = new URL(url).searchParams.get('pool_id');
      if (id === 'special_test_1') return Response.json({ code: 40402, data: {} });
      return Response.json({ code: 0, data: { timezone: 8, pool: {
        pool_gacha_type: 'weapon', pool_type: 'normal', pool_name: 'New weapon pool', up6_name: id === 'weaponbox_invalid' ? 'Missing' : 'Weapon',
        up6_image: '', up6_banner: 'https://web.hycdn.cn/banner.png',
        all: [{ id: 'weapon', name: 'Weapon', rarity: 6, type: 1 }],
      } } });
    };
    const result = await updatePoolData({ root, poolIds: ['weaponbox_new', 'weaponbox_invalid'], fetcher });
    assert.deepEqual(result.added, ['weaponbox_new']);
    assert.deepEqual(result.unavailable, ['special_test_1']);
    assert.equal(result.failed[0].id, 'weaponbox_invalid');
    assert.equal(await readFile(path.join(directory, 'special_test_1.json'), 'utf8'), old);
    const generated = JSON.parse(await readFile(path.join(root, 'apps/desktop/public/data/pools/weaponbox_new.json'), 'utf8'));
    assert.equal(generated.data.pool.up6_banner, 'https://web.hycdn.cn/banner.png');
    assert.deepEqual((await updatePoolData({ root, fetcher })).unchanged, ['weaponbox_new']);
    await assert.rejects(updatePoolData({ root, poolIds: ['../unsafe'], fetcher }), /Invalid pool ID/);
  } finally {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('efgacha-pools-'));
    await rm(root, { recursive: true, force: true });
  }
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
