const assert = require('node:assert/strict');
const { test } = require('node:test');
require('reflect-metadata');
const { Logger } = require('@nestjs/common');
const { LeaderboardService } = require('../dist/modules/leaderboard/leaderboard.service');
const { getBundledPoolConfig } = require('../dist/modules/leaderboard/pool-catalog.service');

test('failed refresh waits for all in-flight leaderboard writes before allowing another run', async (context) => {
  context.mock.method(Logger.prototype, 'log', () => {});
  context.mock.method(Logger.prototype, 'error', () => {});
  const service = new LeaderboardService({}, {});
  let finish;
  let starts = 0;
  service.refreshTotalPullsLeaderboard = () => Promise.reject(new Error('write failed'));
  service.refreshSixStarCountLeaderboard = () => {
    starts++;
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  service.refreshOffBannerCountLeaderboard = () => Promise.resolve();
  const first = service.forceRefresh();
  await new Promise((resolve) => setImmediate(resolve));
  const second = service.forceRefresh();
  assert.equal(starts, 1);
  finish();
  await assert.rejects(first, /write failed/);
  await assert.rejects(second, /write failed/);
});

test('compiled leaderboard uses the canonical catalog for every pool without reading desktop files', async (context) => {
  const pools = new Map(
    ['special_1_0_1', 'weponbox_1_0_1', 'joint_1_2_2'].map((id) => [id, getBundledPoolConfig(id)]),
  );
  const eligiblePools = [...pools].filter(([, config]) => config.pool.up6_ids.length > 0);
  const records = eligiblePools.flatMap(([poolId, config]) => [
    ...config.pool.up6_ids.map((itemId) => ({
      gameAccountId: 'account',
      category: config.pool.pool_gacha_type === 'char' ? 'character' : 'weapon',
      poolId,
      itemId,
      itemName: 'localized UP name',
    })),
    {
      gameAccountId: 'account',
      category: config.pool.pool_gacha_type === 'char' ? 'character' : 'weapon',
      poolId,
      itemId: 'off_banner',
      itemName: 'off-banner fixture',
    },
  ]);
  records.push(
    {
      gameAccountId: 'account',
      category: 'character',
      poolId: 'special_unknown',
      itemName: 'unknown',
    },
    {
      gameAccountId: 'account',
      category: 'character',
      poolId: 'special_unknown',
      itemName: 'unknown',
    },
    {
      gameAccountId: 'account',
      category: 'character',
      poolId: 'standard_unknown',
      itemName: 'standard',
    },
    {
      gameAccountId: 'account',
      category: 'character',
      poolId: eligiblePools.find(([, config]) => config.pool.pool_gacha_type === 'weapon')[0],
      itemName: 'wrong category',
    },
  );
  const cache = [];
  const warnings = [];
  const errors = [];
  context.mock.method(Logger.prototype, 'log', () => {});
  context.mock.method(Logger.prototype, 'warn', (message) => warnings.push(message));
  context.mock.method(Logger.prototype, 'error', (message) => errors.push(message));
  const prisma = {
    leaderboardSettings: { findMany: async () => [{ userId: 'user', hideUid: false }] },
    gameAccount: {
      findMany: async () => [
        {
          id: 'account',
          userId: 'user',
          uid: '12345',
          region: '1',
          _count: { gachaRecords: records.length },
        },
      ],
    },
    gachaRecord: {
      groupBy: async () => [{ gameAccountId: 'account', _count: { id: records.length } }],
      findMany: async (query) => {
        assert.equal(query.where.rarity, 6);
        return records;
      },
    },
    leaderboardCache: {
      deleteMany: async () => ({}),
      createMany: async ({ data }) => {
        cache.push(...data);
        return { count: data.length };
      },
    },
    $transaction: async (callback) => callback(prisma),
  };
  const service = new LeaderboardService(prisma, {
    resolve: async (poolId) => getBundledPoolConfig(poolId),
  });
  await service.forceRefresh();
  assert.deepEqual(errors, []);
  const offBanner = cache.filter((row) => row.type === 'off_banner_count');
  assert.equal(offBanner.length, 1);
  assert.equal(offBanner[0].value, eligiblePools.length);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /special_unknown/);
  for (const [poolId, config] of pools) {
    assert.deepEqual(getBundledPoolConfig(poolId), config);
  }
  assert.equal(getBundledPoolConfig('__proto__'), null);
  assert.equal(getBundledPoolConfig('missing'), null);
});
