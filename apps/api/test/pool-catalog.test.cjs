const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
require('reflect-metadata');
const { PoolCatalogService } = require('../dist/modules/leaderboard/pool-catalog.service');
const { LeaderboardService } = require('../dist/modules/leaderboard/leaderboard.service');

const official = { code: 0, data: { pool: {
  pool_gacha_type: 'char', pool_name: 'Multiple UP', pool_type: 'extra', up6_name: '', up6_image: '',
  rotate_reward_item_list: ['First的信物', 'Second的信物'],
  all: [{ id: 'first', name: 'First', rarity: 6 }, { id: 'second', name: 'Second', rarity: 6 }, { id: 'off', name: 'Off', rarity: 6 }],
} } };

test('server caches official metadata on disk and reloads it independently of desktop files', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'ef-pools-'));
  const previous = process.env.POOL_CACHE_PATH;
  process.env.POOL_CACHE_PATH = path.join(directory, 'pools.json');
  t.after(async () => {
    if (previous === undefined) delete process.env.POOL_CACHE_PATH;
    else process.env.POOL_CACHE_PATH = previous;
    await rm(directory, { recursive: true, force: true });
  });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => { requests.push(new URL(url)); return Response.json(official); });
  const first = new PoolCatalogService();
  const config = await first.resolve('joint_new', 'gryphline@2');
  assert.deepEqual(config.pool.up6_ids, ['first', 'second']);
  assert.equal(requests[0].hostname, 'ef-webview.gryphline.com');
  assert.equal(requests[0].searchParams.get('server_id'), '2');
  assert.equal(requests[0].searchParams.has('token'), false);
  const second = new PoolCatalogService();
  assert.deepEqual(await second.resolve('joint_new', 'gryphline@2'), config);
  assert.equal(requests.length, 1);
  assert.equal(Object.keys(JSON.parse(await readFile(process.env.POOL_CACHE_PATH, 'utf8'))).length, 1);
});

test('cold offline API resolves bundled pools and leaves unknown pools unclassified', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'ef-pools-offline-'));
  const previous = process.env.POOL_CACHE_PATH;
  process.env.POOL_CACHE_PATH = path.join(directory, 'pools.json');
  t.after(async () => {
    if (previous === undefined) delete process.env.POOL_CACHE_PATH;
    else process.env.POOL_CACHE_PATH = previous;
    await rm(directory, { recursive: true, force: true });
  });
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const service = new PoolCatalogService();
  service.logger = { warn() {} };
  const joint = await service.resolve('joint_1_2_2', '1');
  assert.equal(joint.pool.up6_ids.length, 4);
  const weapon = await service.resolve('weponbox_1_5_1', '1');
  assert.equal(weapon.pool.pool_name, '幽寒申领');
  assert.equal(await service.resolve('special_unknown', '1'), null);
});

test('leaderboard matches multiple UP items by ID, skips unknown metadata and isolates regions', async () => {
  const { parsePoolContent } = require('@efgachahelper/pool-data');
  const config = parsePoolContent(official);
  const records = ['first', 'second', 'off'].map(itemId => ({ gameAccountId: 'a', poolId: 'joint_new', category: 'character', itemId, itemName: 'translated name' }));
  records.push({ gameAccountId: 'a', poolId: 'joint_missing', category: 'character', itemId: 'off', itemName: 'unknown' });
  records.push({ gameAccountId: 'b', poolId: 'joint_new', category: 'character', itemId: 'first', itemName: 'First' });
  const requests = [];
  const pools = { resolve: async (id, region) => { requests.push([id, region]); return id === 'joint_missing' ? null : config; } };
  const prisma = {
    gachaRecord: { findMany: async () => records },
    leaderboardSettings: { findMany: async () => [{ userId: 'user', hideUid: false }] },
    gameAccount: { findMany: async () => [
      { id: 'a', userId: 'user', uid: '1', region: '1' },
      { id: 'b', userId: 'user', uid: '2', region: 'gryphline@2' },
    ] },
  };
  const service = new LeaderboardService(prisma, pools);
  let result;
  service.saveLeaderboard = async (_, entries) => { result = entries; };
  service.logger = { warn() {} };
  await service.refreshOffBannerCountLeaderboard();
  assert.equal(result.length, 1);
  assert.equal(result[0].value, 1);
  assert.deepEqual(requests.sort(), [['joint_missing', '1'], ['joint_new', '1'], ['joint_new', 'gryphline@2']]);
});
