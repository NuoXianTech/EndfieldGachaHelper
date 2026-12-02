import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import poolData from '../dist/index.js';
import { generatePoolData, poolDirectory, readPoolCatalog, repositoryRoot, updatePoolData } from '../tools/pools.mjs';

const fixture = (overrides = {}) => ({ code: 0, data: { timezone: 8, pool: {
  pool_gacha_type: 'char', pool_type: 'special', pool_name: '测试池', up6_name: '测试干员', up6_image: '',
  all: [{ id: 'chr_featured', name: '测试干员', rarity: 6 }, { id: 'chr_other', name: '其他干员', rarity: 5 }], ...overrides,
} }, msg: '' });

async function workspace(context) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'efgacha-pools-'));
  context.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('efgacha-pools-'));
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(path.join(root, poolDirectory), { recursive: true });
  return root;
}

async function writeSnapshot(root, id, response) {
  await writeFile(path.join(root, poolDirectory, `${id}.json`), JSON.stringify(response, null, 2) + '\n');
}

test('catalog entries use the same parser as desktop and API without a second schema', async () => {
  const catalog = await readPoolCatalog();
  assert.ok(catalog.size > 0);
  for (const [id, config] of catalog) {
    const snapshot = JSON.parse(await readFile(path.join(repositoryRoot, poolDirectory, `${id}.json`), 'utf8'));
    assert.deepEqual(config, poolData.parsePoolContent(snapshot));
  }
  const joint = catalog.get('joint_1_2_2');
  assert.equal(joint.pool.up6_ids.length, 4);
  assert.equal(catalog.get('rerun_chr_aglina').pool.version_num, '1');
  assert.ok([...catalog.values()].some(config => config.pool.pool_gacha_type === 'weapon'));
});

test('generation keeps raw snapshots intact and updates both consumers after additions and deletions', async context => {
  const root = await workspace(context);
  const firstFile = path.join(root, poolDirectory, 'special_test.json');
  const firstContents = JSON.stringify(fixture());
  await writeFile(firstFile, firstContents);
  assert.deepEqual(await generatePoolData({ root }), { pools: 1, updated: 2 });
  await generatePoolData({ root, check: true });
  assert.equal(await readFile(firstFile, 'utf8'), firstContents);

  const weapon = fixture({ pool_gacha_type: 'weapon', pool_type: 'rerun', version_num: '3' });
  await writeSnapshot(root, 'rerun_weapon', weapon);
  await assert.rejects(generatePoolData({ root, check: true }), /missing or stale/);
  await generatePoolData({ root });
  const apiFile = path.join(root, 'apps/api/vendor/pools.gz');
  const avatarFile = path.join(root, 'apps/desktop/src/generated/pool-avatars.ts');
  const readApiPools = async () => JSON.parse(gunzipSync(await readFile(apiFile)).toString('utf8'));
  const api = await readApiPools();
  const avatars = await import(pathToFileURL(avatarFile).href);
  assert.deepEqual(api.rerun_weapon, poolData.parsePoolContent(weapon));
  assert.deepEqual(avatars.poolAvatarIds.rerun_weapon, ['chr_featured']);
  assert.deepEqual(Object.keys(api).sort(), ['rerun_weapon', 'special_test']);

  const imageFile = path.join(root, 'apps/desktop/public/game/portraits/characters/chr_featured.png');
  await mkdir(path.dirname(imageFile), { recursive: true });
  await writeFile(imageFile, 'image fixture');
  await unlink(firstFile);
  await assert.rejects(generatePoolData({ root, check: true }), /stale/);
  assert.deepEqual(await generatePoolData({ root }), { pools: 1, updated: 2 });
  await assert.rejects(readFile(firstFile), { code: 'ENOENT' });
  assert.deepEqual(Object.keys(await readApiPools()), ['rerun_weapon']);
  assert.ok(!(await readFile(avatarFile, 'utf8')).includes('special_test'));
  assert.equal(await readFile(imageFile, 'utf8'), 'image fixture');
  await generatePoolData({ root, check: true });

  const before = await Promise.all([readFile(apiFile), readFile(avatarFile, 'utf8')]);
  await writeSnapshot(root, 'rerun_weapon', fixture({ up6_name: 'missing' }));
  await assert.rejects(generatePoolData({ root }), /invalid pool content/);
  assert.deepEqual(await Promise.all([readFile(apiFile), readFile(avatarFile, 'utf8')]), before);
});

test('individual generation targets work without the other generated artifact', async context => {
  const root = await workspace(context);
  await writeSnapshot(root, 'special_test', fixture());
  await generatePoolData({ root, target: 'desktop' });
  await generatePoolData({ root, target: 'desktop', check: true });
  await assert.rejects(readFile(path.join(root, 'apps/api/vendor/pools.gz')), { code: 'ENOENT' });
  await generatePoolData({ root, target: 'api' });
  await generatePoolData({ root, check: true });
  await assert.rejects(generatePoolData({ root, target: 'invalid' }), /Unknown generation target/);
});

test('rejects empty catalogs, invalid IDs and missing timezone before emitting files', async context => {
  const root = await workspace(context);
  await assert.rejects(generatePoolData({ root }), /must not be empty/);
  await writeSnapshot(root, 'unsafe-id', fixture());
  await assert.rejects(generatePoolData({ root }), /Invalid pool ID/);
  await unlink(path.join(root, poolDirectory, 'unsafe-id.json'));
  const response = fixture();
  delete response.data.timezone;
  await writeSnapshot(root, 'special_test', response);
  await assert.rejects(generatePoolData({ root }), /invalid pool content/);
});

test('official refresh preserves unavailable and malformed snapshots and imports valid responses', async context => {
  const root = await workspace(context);
  await writeSnapshot(root, 'special_test', fixture());
  const old = await readFile(path.join(root, poolDirectory, 'special_test.json'), 'utf8');
  const fetcher = async url => {
    const query = new URL(url).searchParams;
    assert.equal(query.get('lang'), 'zh-cn');
    assert.equal(query.get('server_id'), '1');
    const id = query.get('pool_id');
    if (id === 'special_test') return Response.json({ code: 40402 });
    if (id === 'weapon_network') throw new Error('offline');
    return Response.json(fixture({ pool_gacha_type: 'weapon', pool_type: 'normal', up6_name: id === 'weapon_invalid' ? 'Missing' : '测试干员',
      up6_banner: 'https://example.com/banner.png', source: 'discarded' }));
  };
  const result = await updatePoolData({ root, poolIds: ['weapon_new', 'weapon_invalid', 'weapon_network'], fetcher });
  assert.deepEqual(result.added, ['weapon_new']);
  assert.deepEqual(result.unavailable, ['special_test']);
  assert.deepEqual(result.failed.map(item => item.id), ['weapon_invalid', 'weapon_network']);
  assert.equal(await readFile(path.join(root, poolDirectory, 'special_test.json'), 'utf8'), old);
  const imported = JSON.parse(await readFile(path.join(root, poolDirectory, 'weapon_new.json'), 'utf8'));
  assert.equal(imported.data.pool.up6_banner, 'https://example.com/banner.png');
  assert.equal(Object.hasOwn(imported.data.pool, 'source'), false);
  assert.equal(Object.hasOwn(imported.data.pool, 'up6_ids'), false);
  await assert.rejects(readFile(path.join(root, poolDirectory, 'weapon_invalid.json')), { code: 'ENOENT' });
  assert.deepEqual((await updatePoolData({ root, fetcher })).unchanged, ['weapon_new']);
  const before = await readFile(path.join(root, poolDirectory, 'weapon_new.json'), 'utf8');
  const failed = await updatePoolData({ root, fetcher: async () => Response.json(fixture({ rotate_list: [{ name: 'invalid', times: 0 }] })) });
  assert.equal(failed.failed.length, 2);
  assert.equal(await readFile(path.join(root, poolDirectory, 'weapon_new.json'), 'utf8'), before);
  await assert.rejects(updatePoolData({ root, poolIds: ['../unsafe'], fetcher }), /Invalid pool ID/);
});

test('maintenance refresh preserves the committed joint snapshot when only the multi-UP field is missing', async context => {
  const root = await workspace(context);
  const id = 'joint_1_2_2';
  const raw = await readFile(path.join(repositoryRoot, poolDirectory, `${id}.json`), 'utf8');
  const file = path.join(root, poolDirectory, `${id}.json`);
  await writeFile(file, raw);
  const partial = JSON.parse(raw);
  delete partial.data.pool.rotate_reward_item_list;
  const result = await updatePoolData({ root, fetcher: async () => Response.json(partial) });
  assert.equal(result.failed[0]?.id, id);
  assert.equal(await readFile(file, 'utf8'), raw);
});
