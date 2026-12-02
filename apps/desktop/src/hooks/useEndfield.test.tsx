import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EndFieldCharInfo } from '@efgachahelper/shared';
import { useGachaSync } from './useEndfield';
import { getInteractionLockSnapshot } from './useInteractionLock';
import type { FetchAllGachaOptions } from '../features/endfield/endfieldApi';
import { saveAccountAppToken } from '../lib/storage/preferences';

const mocks = vi.hoisted(() => ({
  fetchRecords: vi.fn(),
  saveRerunCounts: vi.fn(),
  saveCharacters: vi.fn(),
  saveWeapons: vi.fn(),
  readCharacters: vi.fn(),
  readWeapons: vi.fn(),
}));

vi.mock('../features/endfield/endfieldApi', async importOriginal => ({
  ...await importOriginal<typeof import('../features/endfield/endfieldApi')>(),
  fetchU8TokenByUid: vi.fn().mockResolvedValue('fixture-u8'),
  fetchAllGachaRecords: mocks.fetchRecords,
}));
vi.mock('../lib/storage', () => ({
  getAccounts: vi.fn().mockResolvedValue([{ uid: 'fixture-account', provider: 'hypergryph' }]),
  getAccountHgUid: () => 'fixture-hg-uid',
  getAccountServerId: () => '1',
  getGachaRecords: mocks.readCharacters,
  getWeaponRecords: mocks.readWeapons,
  addGachaRecords: mocks.saveCharacters,
  addWeaponRecords: mocks.saveWeapons,
  notifyStorageChange: vi.fn(),
}));
vi.mock('../lib/rerunCounts', () => ({ saveRerunCounts: mocks.saveRerunCounts }));
vi.mock('../lib/poolCatalog', () => ({
  getPoolContext: () => ({ provider: 'hypergryph', serverId: '1' }),
  loadPoolConfig: vi.fn().mockResolvedValue(null),
}));

beforeEach(() => {
  localStorage.clear();
  saveAccountAppToken('hypergryph', 'fixture-hg-uid', 'fixture-app-token');
  mocks.readCharacters.mockResolvedValue([{ seqId: '150', poolId: 'special_fixture' }]);
  mocks.readWeapons.mockResolvedValue([{ seqId: '200', poolId: 'weaponbox_fixture' }]);
  const records: EndFieldCharInfo[] = Array.from({ length: 150 }, (_, index) => ({
    seqId: String(index + 1), poolId: 'special_fixture', poolName: 'Fixture',
    charId: 'char_fixture', charName: 'Fixture', rarity: 4,
    isNew: false, isFree: false, gachaTs: '1',
  }));
  mocks.fetchRecords.mockResolvedValue({
    character: { E_CharacterGachaPoolType_Special: records },
    weapon: { E_WeaponGachaPoolType_All: [] },
    rerunCounts: { character: [], weapon: [] }, poolIds: [], unconfirmedCategories: [], failedPools: [],
  });
  mocks.saveCharacters.mockResolvedValue(150);
  mocks.saveWeapons.mockResolvedValue(0);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(cleanup);

it('shows a string database error after fetching more than 100 records and allows retry', async () => {
  const error = 'error returned from database: (code: 5) database is locked';
  localStorage.setItem('efgh.gachaHistoryVersion.fixture-account', '2');
  mocks.saveCharacters.mockRejectedValueOnce(error);
  const { result } = renderHook(useGachaSync);

  await act(async () => {
    await expect(result.current.syncRecords('fixture-account')).rejects.toBe(error);
  });
  expect(result.current.progress).toMatchObject({ status: 'error', error });
  expect(localStorage.getItem('efgh.gachaHistoryVersion.fixture-account')).toBeNull();
  expect(getInteractionLockSnapshot().locked).toBe(false);

  await act(async () => {
    expect(await result.current.syncRecords('fixture-account')).toBe(150);
  });
  expect(result.current.progress).toMatchObject({ status: 'done', recordsFetched: 150 });
  expect(mocks.fetchRecords).toHaveBeenLastCalledWith('fixture-u8', expect.objectContaining({
    existingCharSeqIdsByPool: {},
    existingWeaponSeqIdsByPool: { E_WeaponGachaPoolType_All: new Set() },
  }));
  expect(getInteractionLockSnapshot().locked).toBe(false);
});

it('repairs old partial history before enabling incremental sync for that account', async () => {
  const { result } = renderHook(useGachaSync);
  await act(async () => { await result.current.syncRecords('fixture-account'); });
  expect(mocks.fetchRecords).toHaveBeenLastCalledWith('fixture-u8', expect.objectContaining({
    existingCharSeqIdsByPool: {},
    existingWeaponSeqIdsByPool: { E_WeaponGachaPoolType_All: new Set() },
  }));
  expect(localStorage.getItem('efgh.gachaHistoryVersion.fixture-account')).toBe('2');

  await act(async () => { await result.current.syncRecords('fixture-account'); });
  expect(mocks.fetchRecords).toHaveBeenLastCalledWith('fixture-u8', expect.objectContaining({
    existingCharSeqIdsByPool: { E_CharacterGachaPoolType_Special: new Set(['150']) },
    existingWeaponSeqIdsByPool: { E_WeaponGachaPoolType_All: new Set(['200']) },
  }));
});

it('does not mark history complete while any official pool failed', async () => {
  mocks.fetchRecords.mockResolvedValueOnce({
    character: {}, weapon: { E_WeaponGachaPoolType_All: [] },
    rerunCounts: { character: [], weapon: [] }, poolIds: [], unconfirmedCategories: [], failedPools: ['E_CharacterGachaPoolType_Special'],
  });
  const { result } = renderHook(useGachaSync);
  await act(async () => { await result.current.syncRecords('fixture-account'); });
  expect(result.current.progress.failedPools).toEqual(['E_CharacterGachaPoolType_Special']);
  expect(localStorage.getItem('efgh.gachaHistoryVersion.fixture-account')).toBeNull();
});

it('keeps discovered pool names in live progress and the partial failure result', async () => {
  let finish!: () => void;
  let started!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const fetching = new Promise<void>(resolve => { started = resolve; });
  const poolNames = { weponbox_1_5_1: '幽寒申领' };
  mocks.fetchRecords.mockImplementationOnce(async (_token: string, options: FetchAllGachaOptions) => {
    options.onPoolNames?.(poolNames);
    options.onProgress?.('weapon', 'weponbox_1_5_1', 1, 1, 0);
    started();
    await pending;
    return { character: {}, weapon: { E_WeaponGachaPoolType_All: [] }, rerunCounts: { character: [], weapon: [] }, poolIds: [], unconfirmedCategories: [], failedPools: ['weponbox_1_5_1'] };
  });
  const { result } = renderHook(useGachaSync);
  let sync!: Promise<number>;
  await act(async () => {
    sync = result.current.syncRecords('fixture-account');
    await fetching;
  });
  expect(result.current.progress).toMatchObject({ status: 'fetching_records', poolType: 'weponbox_1_5_1', poolNames });
  await act(async () => { finish(); await sync; });
  expect(result.current.progress).toMatchObject({ status: 'done', unconfirmedCategories: [], failedPools: ['weponbox_1_5_1'], poolNames });
});

it('saves available official counts under the selected UID and reports only the unavailable category', async () => {
  const counts = [{ poolId: 'rerun_a', poolName: 'A', totalPullCount: 71 }];
  mocks.fetchRecords.mockResolvedValueOnce({
    character: {}, weapon: { E_WeaponGachaPoolType_All: [] }, poolIds: [], unconfirmedCategories: [], failedPools: [],
    rerunCounts: { character: counts, weapon: null },
  });
  const { result } = renderHook(useGachaSync);
  await act(async () => { await result.current.syncRecords('fixture-account'); });
  expect(mocks.saveRerunCounts).toHaveBeenCalledTimes(1);
  expect(mocks.saveRerunCounts).toHaveBeenCalledWith('fixture-account', 'character', counts, expect.any(Number));
  expect(result.current.progress).toMatchObject({ status: 'done', recordsFetched: 0, unconfirmedCategories: [], failedPools: [], missingRerunCounts: ['weapon'] });
});


it('repairs an old completion marker and scans past existing records after unconfirmed discovery', async () => {
  const key = 'efgh.gachaHistoryVersion.fixture-account';
  localStorage.setItem(key, '1');
  mocks.fetchRecords.mockResolvedValueOnce({ character: {}, weapon: { E_WeaponGachaPoolType_All: [] },
    rerunCounts: { character: [], weapon: [] }, poolIds: [], failedPools: [], unconfirmedCategories: ['weapon'] });
  const { result } = renderHook(useGachaSync);
  await act(async () => { await result.current.syncRecords('fixture-account'); });
  expect(result.current.progress.unconfirmedCategories).toEqual(['weapon']);
  expect(localStorage.getItem(key)).toBeNull();
  await act(async () => { await result.current.syncRecords('fixture-account'); });
  for (const call of mocks.fetchRecords.mock.calls) {
    const options = call[1] as FetchAllGachaOptions;
    expect(options.existingCharSeqIdsByPool).toEqual({});
    expect(options.existingWeaponSeqIdsByPool?.E_WeaponGachaPoolType_All?.size).toBe(0);
  }
  expect(localStorage.getItem(key)).toBe('2');
});
