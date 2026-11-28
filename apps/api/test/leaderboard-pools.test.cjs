const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
require('reflect-metadata');
const { Logger } = require('@nestjs/common');
const { LeaderboardService } = require('../dist/modules/leaderboard/leaderboard.service');
const { getBundledPoolConfig } = require('../dist/generated/pool-catalog');

test('compiled leaderboard uses the canonical catalog for every pool without reading desktop files', async context => {
  const sourceDirectory = path.resolve(__dirname, '../../../data/pools');
  const pools = readdirSync(sourceDirectory).filter(file => file.endsWith('.json')).map(file => JSON.parse(readFileSync(path.join(sourceDirectory, file), 'utf8')));
  const getFeaturedIds = pool => pool.featuredItemIds ?? (pool.featuredItemId ? [pool.featuredItemId] : []);
  const eligiblePools = pools.filter(pool => getFeaturedIds(pool).length > 0);
  const records = eligiblePools.flatMap(pool => [
    ...getFeaturedIds(pool).map(itemId => ({ gameAccountId: 'account', category: pool.category, poolId: pool.id, itemId, itemName: 'localized UP name' })),
    { gameAccountId: 'account', category: pool.category, poolId: pool.id, itemId: 'off_banner', itemName: 'off-banner fixture' },
  ]);
  records.push(
    { gameAccountId: 'account', category: 'character', poolId: 'special_unknown', itemName: 'unknown' },
    { gameAccountId: 'account', category: 'character', poolId: 'special_unknown', itemName: 'unknown' },
    { gameAccountId: 'account', category: 'character', poolId: 'standard_unknown', itemName: 'standard' },
    { gameAccountId: 'account', category: 'character', poolId: eligiblePools.find(pool => pool.category === 'weapon').id, itemName: 'wrong category' },
  );
  const cache = [];
  const warnings = [];
  const errors = [];
  context.mock.method(Logger.prototype, 'log', () => {});
  context.mock.method(Logger.prototype, 'warn', message => warnings.push(message));
  context.mock.method(Logger.prototype, 'error', message => errors.push(message));
  const prisma = {
    leaderboardSettings: { findMany: async () => [{ userId: 'user', hideUid: false }] },
    gameAccount: { findMany: async () => [{ id: 'account', userId: 'user', uid: '12345', region: '1', _count: { gachaRecords: records.length } }] },
    gachaRecord: {
      groupBy: async () => [{ gameAccountId: 'account', _count: { id: records.length } }],
      findMany: async query => { assert.equal(query.where.rarity, 6); return records; },
    },
    leaderboardCache: {
      deleteMany: async () => ({}),
      createMany: async ({ data }) => { cache.push(...data); return { count: data.length }; },
    },
    $transaction: async callback => callback(prisma),
  };
  const service = new LeaderboardService(prisma, { resolve: async poolId => getBundledPoolConfig(poolId) });
  await service.forceRefresh();
  assert.deepEqual(errors, []);
  const offBanner = cache.filter(row => row.type === 'off_banner_count');
  assert.equal(offBanner.length, 1);
  assert.equal(offBanner[0].value, eligiblePools.length);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /special_unknown/);
  for (const pool of pools) {
    assert.deepEqual(getBundledPoolConfig(pool.id).pool.up6_ids, getFeaturedIds(pool));
  }
  assert.equal(getBundledPoolConfig('__proto__'), null);
  assert.equal(getBundledPoolConfig('missing'), null);
});
