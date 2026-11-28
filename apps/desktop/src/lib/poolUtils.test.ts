// @vitest-environment node
import { readFile, readdir } from 'node:fs/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { loadPoolConfig, isUpItem, aggregateWeaponRecordsToSessions, calculateWeaponPoolStatus } from './poolUtils';
import type { UnifiedGachaRecord } from './storage';

vi.mock('./db', () => ({ getDB: () => Promise.resolve({ execute: () => Promise.resolve({}), select: () => Promise.resolve([]) }) }));
vi.mock('./tauriHttp', () => ({ tauriFetcher: () => Promise.resolve(new Response('', { status: 404 })) }));

afterEach(() => { vi.unstubAllGlobals(); });

it('does not invent normal-banner cumulative rewards for rerun weapons', () => {
  const records: UnifiedGachaRecord[] = Array.from({ length: 18 }, (_, index) => ({
    uid: 'account', recordUid: String(index), fetchedAt: 0, category: 'weapon', poolId: 'rerun_wpn_test', poolName: 'Rerun',
    rarity: 4, isNew: false, gachaTs: String(1000 + index), seqId: String(index), weaponId: 'weapon', itemName: 'Weapon',
  }));
  const sessions = aggregateWeaponRecordsToSessions(records, null);
  expect(sessions.every(session => session.cumulativeReward === undefined)).toBe(true);
  expect(calculateWeaponPoolStatus(sessions, null).nextCumulativeReward).toBeUndefined();
  const normal = aggregateWeaponRecordsToSessions(records.map(record => ({ ...record, poolId: 'weaponbox_test' })), null);
  expect(normal[9]?.cumulativeReward).toBe('box');
  expect(normal[17]?.cumulativeReward).toBe('up');
});

it('loads generated pool metadata and recognizes the featured item for every pool', async () => {
  const directory = new URL('../../public/data/pools/', import.meta.url);
  const files = (await readdir(directory)).filter(file => file.endsWith('.json'));
  const fetchMock = vi.fn(async (url: string) => {
    expect(url).toMatch(/^\/data\/pools\/[a-z0-9_]+\.json$/);
    return new Response(await readFile(new URL(url.split('/').at(-1)!, directory), 'utf8'), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const config = await loadPoolConfig(file.slice(0, -5));
    expect(config).not.toBeNull();
    const featured = config!.pool.all.find(item => item.name === config!.pool.up6_name);
    expect(featured?.rarity).toBe(6);
    expect(isUpItem(featured!.name, config)).toBe(true);
    for (const id of config!.pool.up6_ids) expect(isUpItem('localized name', config, id)).toBe(true);
    expect(isUpItem('not-the-featured-item', config)).toBe(false);
    expect(await loadPoolConfig(file.slice(0, -5))).toBe(config);
  }
  expect(fetchMock).toHaveBeenCalledTimes(files.length);
  const joint = await loadPoolConfig('joint_1_2_2');
  expect(joint?.pool.up6_ids).toHaveLength(4);
  expect((await loadPoolConfig('rerun_chr_aglina'))?.pool.version_num).toBe('1');
});

it('keeps unknown pool metadata unavailable instead of making up UP information', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
  const config = await loadPoolConfig('special_unknown_999');
  expect(config).toBeNull();
  expect(isUpItem('any-item', config)).toBe(false);
});
