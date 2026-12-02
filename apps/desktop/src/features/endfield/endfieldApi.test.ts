// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { discoverCharPoolTypes, discoverWeaponPools, fetchAllGachaRecords, fetchAllCharPoolRecords, fetchAllWeaponPoolRecords, type FetchLike } from './endfieldApi';

describe('non-pull reward pagination', () => {
  it.each(['char', 'weapon'] as const)('skips %s rewards and follows the raw cursor through reward-only pages', async category => {
    const cursors: Array<string | null> = [];
    const rewardKind = category === 'char' ? 'gift_intel_book' : 'gift_weapon_box';
    const reward = (seqId: string, kind = rewardKind) => ({
      seqId, poolId: 'fixture', poolName: 'Fixture', kind, nameText: 'Reward', gachaTs: '1',
    });
    const pull = (seqId: string, kind = 'gacha') => ({
      seqId, poolId: 'fixture', poolName: 'Fixture', kind, gachaTs: '1', rarity: 6,
      ...(category === 'char' ? { charId: 'char_fixture', charName: 'Character', isFree: false }
        : { weaponId: 'weapon_fixture', weaponName: 'Weapon', weaponType: 'Sword' }),
    });
    const fetcher: FetchLike = input => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      const cursor = url.searchParams.get('seq_id');
      cursors.push(cursor);
      if (cursors.length > 3) throw new Error('Pagination did not advance');
      const list = cursor === null ? [pull('6'), reward('5')]
        : cursor === '5' ? [reward('4', category === 'char' ? 'gift_operator_token' : rewardKind), reward('3')]
          : [pull('2', category === 'char' ? 'gift_operator' : 'gacha'), reward('1')];
      return Promise.resolve(Response.json({ code: 0, data: { list, hasMore: cursor !== '3' } }));
    };
    const options = { fetcher, minDelayMs: 0, maxDelayMs: 0 };
    const records = category === 'char'
      ? await fetchAllCharPoolRecords('fixture', 'E_CharacterGachaPoolType_Special', options)
      : await fetchAllWeaponPoolRecords('fixture', undefined, options);
    expect(cursors).toEqual([null, '5', '3']);
    expect(records.map(record => record.seqId)).toEqual(['6', '2']);
    if (category === 'char') expect(records[1]).toMatchObject({ kind: 'gift_operator', isFree: true });
  });
});

describe('official pool discovery', () => {
  it('keeps official weapon pool names and reports the active pool before requesting its records', async () => {
    const onProgress = vi.fn();
    const onPoolNames = vi.fn();
    const fetcher: FetchLike = input => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname.endsWith('/char/meta')) return Promise.resolve(Response.json({ code: 0, data: { tabs: [{ poolType: 'E_CharacterGachaPoolType_Standard' }] } }));
      if (url.pathname.endsWith('/weapon/pool')) return Promise.resolve(Response.json({ code: 0, data: [
        { poolId: 'weponbox_1_5_1', poolType: 'normal', poolName: ' 幽寒申领 ' },
        { poolId: 'rerun_wpn_fixture', poolType: 'rerun', poolName: '重构测试池' },
      ] }));
      if (url.pathname.endsWith('/record/weapon')) {
        expect(onPoolNames).toHaveBeenCalledWith({ weponbox_1_5_1: '幽寒申领', rerun_wpn_fixture: '重构测试池' });
        expect(onProgress).toHaveBeenLastCalledWith('weapon', url.searchParams.has('pool_ids') ? 'E_WeaponGachaPoolType_Rerun' : 'weponbox_1_5_1', expect.any(Number), 2, 0);
      }
      return Promise.resolve(Response.json({ code: 0, data: { list: [], hasMore: false } }));
    };
    const result = await fetchAllGachaRecords('fixture', { fetcher, onProgress, onPoolNames, poolSwitchMinDelayMs: 0, poolSwitchMaxDelayMs: 0, categorySwitchDelayMs: 0 });
    expect(onPoolNames).toHaveBeenCalledTimes(1);
    expect(result.failedPools).toEqual([]);
  });

  it.each([undefined, {}, { list: [], hasMore: true }, { list: [{ poolId: 'special_new' }], hasMore: true }])('rejects an invalid later page instead of accepting partial records: %j', async data => {
    for (const category of ['char', 'weapon'] as const) {
      const fetcher: FetchLike = input => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        return Promise.resolve(Response.json({ code: 0, data: url.searchParams.has('seq_id') ? data : { list: [{ seqId: '123', poolId: 'special_new' }], hasMore: true } }));
      };
      const options = { fetcher, minDelayMs: 0, maxDelayMs: 0 };
      const result = category === 'char' ? fetchAllCharPoolRecords('fixture', 'E_CharacterGachaPoolType_Special', options) : fetchAllWeaponPoolRecords('fixture', undefined, options);
      await expect(result).rejects.toThrow(/page|pagination/i);
    }
  });

  it('rejects a repeated cursor before a third network request', async () => {
    for (const category of ['char', 'weapon'] as const) {
      let requests = 0;
      const fetcher: FetchLike = () => {
        if (++requests > 2) return Promise.reject(new Error('third request reached'));
        return Promise.resolve(Response.json({ code: 0, data: { list: [{ seqId: '123', poolId: 'pool_new' }], hasMore: true } }));
      };
      const options = { fetcher, minDelayMs: 0, maxDelayMs: 0 };
      const result = category === 'char' ? fetchAllCharPoolRecords('fixture', 'E_CharacterGachaPoolType_Special', options) : fetchAllWeaponPoolRecords('fixture', undefined, options);
      await expect(result).rejects.toThrow(/pagination/i);
      expect(requests).toBe(2);
    }
  });
  it('syncs dynamically discovered character types and individual/merged weapon pools', async () => {
    const urls: URL[] = [];
    const fetcher: FetchLike = input => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      urls.push(url);
      let data: unknown;
      if (url.pathname.endsWith('/char/meta')) data = { tabs: [{ poolType: 'E_CharacterGachaPoolType_Rerun' }, { poolType: 'E_CharacterGachaPoolType_Joint' }, { poolType: 'E_CharacterGachaPoolType_Future' }] };
      else if (url.pathname.endsWith('/weapon/pool')) data = [{ poolId: 'weaponbox_new', poolType: 'normal' }, { poolId: 'rerun_wpn_a', poolType: 'rerun' }, { poolId: 'rerun_wpn_b', poolType: 'rerun' }];
      else data = { list: [{ poolId: url.pathname.endsWith('/char') ? 'joint_new' : url.searchParams.get('pool_id') ?? 'rerun_wpn_a', seqId: String(urls.length), kind: 'gift_test' }], hasMore: false };
      return Promise.resolve(Response.json({ code: 0, data }));
    };
    const result = await fetchAllGachaRecords('fixture-token', {
      fetcher, provider: 'gryphline', serverId: '2', minDelayMs: 0, maxDelayMs: 0,
      poolSwitchMinDelayMs: 0, poolSwitchMaxDelayMs: 0, categorySwitchDelayMs: 0,
    });
    expect(Object.keys(result.character)).toEqual(['E_CharacterGachaPoolType_Rerun', 'E_CharacterGachaPoolType_Joint', 'E_CharacterGachaPoolType_Future']);
    expect(result.character.E_CharacterGachaPoolType_Joint?.[0]?.isFree).toBe(true);
    expect(result.poolIds).toContain('joint_new');
    expect(result.poolIds).toContain('rerun_wpn_b');
    expect(urls.some(url => url.searchParams.get('pool_ids') === 'rerun_wpn_a,rerun_wpn_b')).toBe(true);
    expect(urls.some(url => url.searchParams.get('pool_id') === 'weaponbox_new')).toBe(true);
    expect(urls.every(url => url.hostname === 'ef-webview.gryphline.com' && url.searchParams.get('server_id') === '2')).toBe(true);
  });

  it('falls back on discovery errors without turning cancellation into a fallback', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await discoverCharPoolTypes('fixture', { fetcher })).toContain('E_CharacterGachaPoolType_Rerun');
    expect(await discoverWeaponPools('fixture', { fetcher })).toBeNull();
    const controller = new AbortController();
    controller.abort();
    await expect(discoverCharPoolTypes('fixture', { fetcher, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('keeps the merged weapon parameter when the official list contains only one rerun banner', async () => {
    const urls: URL[] = [];
    const fetcher: FetchLike = input => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      urls.push(url);
      const data = url.pathname.endsWith('/char/meta') ? { tabs: [{ poolType: 'E_CharacterGachaPoolType_Special' }] }
        : url.pathname.endsWith('/weapon/pool') ? [{ poolId: 'rerun_wpn_only', poolType: 'rerun' }]
          : { list: [], hasMore: false };
      return Promise.resolve(Response.json({ code: 0, data }));
    };
    await fetchAllGachaRecords('fixture', { fetcher, categorySwitchDelayMs: 0 });
    const weaponRequest = urls.find(url => url.pathname.endsWith('/record/weapon'))!;
    expect(weaponRequest.searchParams.get('pool_ids')).toBe('rerun_wpn_only');
    expect(weaponRequest.searchParams.has('pool_id')).toBe(false);
  });

  it('preserves successful pools and reports failed ones without saving an incomplete page sequence', async () => {
    const fetcher: FetchLike = input => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname.endsWith('/char/meta')) return Promise.resolve(Response.json({ code: 0, data: { tabs: [{ poolType: 'E_CharacterGachaPoolType_Special' }, { poolType: 'E_CharacterGachaPoolType_Rerun' }] } }));
      if (url.pathname.endsWith('/weapon/pool')) return Promise.resolve(Response.json({ code: 0, data: [{ poolId: 'weaponbox_ok' }, { poolId: 'weaponbox_failed' }] }));
      if (url.searchParams.get('pool_id') === 'weaponbox_failed' || url.searchParams.has('seq_id')) return Promise.reject(new Error('page unavailable'));
      return Promise.resolve(Response.json({ code: 0, data: { list: [{ poolId: 'fixture', seqId: '123' }], hasMore: url.searchParams.get('pool_type') === 'E_CharacterGachaPoolType_Rerun' } }));
    };
    const result = await fetchAllGachaRecords('fixture', { fetcher, minDelayMs: 0, maxDelayMs: 0, poolSwitchMinDelayMs: 0, poolSwitchMaxDelayMs: 0, categorySwitchDelayMs: 0 });
    expect(result.failedPools).toEqual(['E_CharacterGachaPoolType_Rerun', 'weaponbox_failed']);
    expect(result.character.E_CharacterGachaPoolType_Special).toHaveLength(1);
    expect(result.character.E_CharacterGachaPoolType_Rerun).toBeUndefined();
    expect(result.weapon.E_WeaponGachaPoolType_All).toHaveLength(1);
  });
});

// Response fields mirror the official WebView and the reference RerunCountEntry type.
// The counts below are synthetic and deliberately differ from the empty local pull history.
it('fetches both official rerun totals even with no local pulls, and isolates a failed category', async () => {
  const requests: URL[] = [];
  let failWeapon = false;
  const fetcher: FetchLike = input => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    requests.push(url);
    const path = url.pathname;
    if (path.endsWith('/char/meta')) return Promise.resolve(Response.json({ code: 0, data: { tabs: [{ poolType: 'E_CharacterGachaPoolType_Rerun' }] } }));
    if (path.endsWith('/weapon/pool')) return Promise.resolve(Response.json({ code: 0, data: [] }));
    if (path.endsWith('/rerun-counts')) {
      const weapon = path.includes('/weapon/');
      if (weapon && failWeapon) return Promise.resolve(Response.json({ code: 1, data: [] }));
      return Promise.resolve(Response.json({ code: 0, data: [{ poolId: weapon ? 'rerun_wpn_a' : 'rerun_chr_a', poolName: 'A', totalPullCount: weapon ? 30 : 0 }] }));
    }
    return Promise.resolve(Response.json({ code: 0, data: { list: [], hasMore: false } }));
  };
  const options = { fetcher, provider: 'gryphline' as const, serverId: '3', lang: 'zh-cn', categorySwitchDelayMs: 0 };
  const result = await fetchAllGachaRecords('fixture', options);
  const totals = requests.filter(url => url.pathname.endsWith('/rerun-counts'));
  expect(totals.map(url => url.pathname).sort()).toEqual(['/api/record/char/rerun-counts', '/api/record/weapon/rerun-counts']);
  expect(totals.every(url => url.host === 'ef-webview.gryphline.com' && url.searchParams.get('server_id') === '3' && url.searchParams.get('lang') === 'zh-cn' && url.searchParams.get('token') === 'fixture')).toBe(true);
  expect(result.rerunCounts.character?.[0]?.totalPullCount).toBe(0);
  expect(result.rerunCounts.weapon?.[0]?.totalPullCount).toBe(30);
  failWeapon = true;
  const partial = await fetchAllGachaRecords('fixture', options);
  expect(partial.rerunCounts).toEqual({ character: result.rerunCounts.character, weapon: null });
  expect(partial.failedPools).toEqual([]);
});


it('reports uncertain coverage when weapon discovery fails and the compatibility page is empty', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  let fallbackRequests = 0;
  const fetcher: FetchLike = input => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.pathname.endsWith('/weapon/pool')) return Promise.reject(new Error('offline'));
    if (url.pathname.endsWith('/record/weapon') && !url.searchParams.has('pool_id')) fallbackRequests++;
    const data = url.pathname.endsWith('/char/meta') ? { tabs: [{ poolType: 'E_CharacterGachaPoolType_Special' }] }
      : url.pathname.endsWith('/rerun-counts') ? [] : { list: [], hasMore: false };
    return Promise.resolve(Response.json({ code: 0, data }));
  };
  const result = await fetchAllGachaRecords('fixture', { fetcher, categorySwitchDelayMs: 0 });
  expect(fallbackRequests).toBe(1);
  expect(result.unconfirmedCategories).toEqual(['weapon']);
});
