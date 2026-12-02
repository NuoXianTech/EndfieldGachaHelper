import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BindingAccount, UserBindingsResponse } from '@efgachahelper/shared';
import type { StoredAccount } from '../lib/storage/types';
import { getAppToken, saveAppToken } from '../lib/storage/preferences';
import { makeAccountKey } from '../lib/storage/accounts';
import { useAuth, useGachaSync } from './useEndfield';

const mocks = vi.hoisted(() => ({
  grant: vi.fn(), bindings: vi.fn(), u8: vi.fn(), records: vi.fn(),
  accounts: vi.fn(), addAccounts: vi.fn(),
}));
vi.mock('../features/endfield/endfieldApi', async importOriginal => ({
  ...await importOriginal<typeof import('../features/endfield/endfieldApi')>(),
  grantAppToken: mocks.grant, fetchBindingList: mocks.bindings,
  fetchU8TokenByUid: mocks.u8, fetchAllGachaRecords: mocks.records,
}));
vi.mock('../lib/storage', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/storage')>(),
  getAccounts: mocks.accounts, addAccountsFromBinding: mocks.addAccounts,
  getGachaRecords: vi.fn().mockResolvedValue([]),
  getWeaponRecords: vi.fn().mockResolvedValue([]),
}));
vi.mock('../lib/poolCatalog', () => ({
  getPoolContext: () => ({ provider: 'hypergryph', serverId: '1' }),
  loadPoolConfig: vi.fn().mockResolvedValue(null),
}));

function binding(uid: string, servers = ['1']): BindingAccount {
  return {
    uid, channelMasterId: 1, channelName: 'Fixture', isOfficial: true,
    isDefault: true, isDeleted: false, isBanned: false, registerTs: 0,
    roles: servers.map(serverId => ({
      roleId: `role-${uid}-${serverId}`, serverId, serverName: 'Fixture', nickName: 'Fixture',
      level: 1, isDefault: true, isBanned: false, registerTs: 0,
    })),
  };
}
function bindingResponse(...bindings: BindingAccount[]): UserBindingsResponse {
  return { status: 0, msg: 'OK', data: { list: [{ appCode: 'endfield', appName: 'Endfield', supportMultiServer: true, bindingList: bindings }] } };
}
const storedAccounts = new Map<string, StoredAccount>();
const roleKey = (uid: string, server = '1', provider: 'hypergryph' | 'gryphline' = 'hypergryph') =>
  makeAccountKey(server, `role-${uid}-${server}`, provider);

beforeEach(() => {
  localStorage.clear();
  storedAccounts.clear();
  mocks.grant.mockImplementation((token: string) => Promise.resolve(`app-${token}`));
  mocks.bindings.mockImplementation((token: string) => Promise.resolve(bindingResponse(binding(token.slice(4)))));
  mocks.u8.mockResolvedValue('fixture-u8');
  mocks.records.mockResolvedValue({ character: {}, weapon: { E_WeaponGachaPoolType_All: [] }, unconfirmedCategories: [], failedPools: [], poolIds: [], rerunCounts: { character: [], weapon: [] } });
  mocks.accounts.mockImplementation(() => Promise.resolve([...storedAccounts.values()]));
  mocks.addAccounts.mockImplementation((binding: BindingAccount, provider: 'hypergryph' | 'gryphline') => {
    const accounts = binding.roles.map(role => ({
      uid: makeAccountKey(role.serverId, role.roleId, provider), hgUid: binding.uid, provider,
      serverId: role.serverId, channelName: 'Fixture', roles: [role], addedAt: 0,
    }));
    for (const account of accounts) storedAccounts.set(account.uid, account);
    return Promise.resolve(accounts);
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(cleanup);

it('uses the matching credential when switching A → B → A on the same platform', async () => {
  const auth = renderHook(useAuth);
  await act(async () => { await auth.result.current.authenticate('A'); });
  await act(async () => { await auth.result.current.authenticate('B'); });
  const sync = renderHook(useGachaSync);
  for (const uid of ['A', 'B', 'A']) {
    await act(async () => { await sync.result.current.syncRecords(roleKey(uid)); });
    expect(mocks.u8).toHaveBeenLastCalledWith(uid, `app-${uid}`, expect.objectContaining({ provider: 'hypergryph', serverId: '1' }));
  }
});

it('does not replace a working credential when another login fails to fetch bindings', async () => {
  const auth = renderHook(useAuth);
  await act(async () => { await auth.result.current.authenticate('A'); });
  mocks.bindings.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { await expect(auth.result.current.authenticate('B')).rejects.toThrow('offline'); });
  const sync = renderHook(useGachaSync);
  await act(async () => { await sync.result.current.syncRecords(roleKey('A')); });
  expect(mocks.u8).toHaveBeenLastCalledWith('A', 'app-A', expect.anything());
});

it('preserves the old platform token until its ownership can be verified', async () => {
  saveAppToken('hypergryph', 'legacy-A');
  const auth = renderHook(useAuth);
  await act(async () => { await auth.result.current.authenticate('B'); });
  expect(getAppToken('hypergryph')).toBe('legacy-A');
});

it('blocks mismatched legacy credentials before requesting a sync ticket', async () => {
  saveAppToken('hypergryph', 'app-B');
  await mocks.addAccounts(binding('A'), 'hypergryph');
  const sync = renderHook(useGachaSync);
  await act(async () => {
    await expect(sync.result.current.syncRecords(roleKey('A'))).rejects.toThrow('重新添加该账号');
  });
  expect(mocks.u8).not.toHaveBeenCalled();
  expect(mocks.records).not.toHaveBeenCalled();
  expect(sync.result.current.progress.status).toBe('error');
  expect(sync.result.current.progress.error).toContain('重新添加该账号');
});

it('shares credentials across roles of one binding without mixing platforms', async () => {
  const auth = renderHook(useAuth);
  mocks.bindings.mockResolvedValueOnce(bindingResponse(binding('same', ['1'])));
  await act(async () => { await auth.result.current.authenticate('cn', 'hypergryph'); });
  mocks.bindings.mockResolvedValueOnce(bindingResponse(binding('same', ['2', '3'])));
  await act(async () => { await auth.result.current.authenticate('global', 'gryphline'); });
  const sync = renderHook(useGachaSync);
  for (const server of ['2', '3']) {
    await act(async () => { await sync.result.current.syncRecords(roleKey('same', server, 'gryphline')); });
    expect(mocks.u8).toHaveBeenLastCalledWith('same', 'app-global', expect.objectContaining({ provider: 'gryphline', serverId: server }));
  }
  await act(async () => { await sync.result.current.syncRecords(roleKey('same')); });
  expect(mocks.u8).toHaveBeenLastCalledWith('same', 'app-cn', expect.objectContaining({ provider: 'hypergryph', serverId: '1' }));
});
