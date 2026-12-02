import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SYNC_CONFIG } from '@efgachahelper/shared';
import { useSyncAuth } from './useSyncAuth';
import {
  getSyncConfig,
  saveSyncConfig,
  markForceFullDownload,
  getForceFullDownloadUids,
} from './config';
import { downloadCursorKey, getDownloadCursor, saveDownloadCursors } from './downloadCursor';

const mocks = vi.hoisted(() => ({
  download: vi.fn(),
  upload: vi.fn(),
  readChar: vi.fn(),
  acknowledge: vi.fn(),
  merge: vi.fn(),
  accounts: vi.fn(),
  status: vi.fn(),
  saveAccount: vi.fn(),
}));
vi.mock('../../lib/syncApi', () => ({
  syncApi: { uploadRecords: mocks.upload, downloadRecords: mocks.download, getSyncStatus: mocks.status },
  SyncApiError: class extends Error {},
}));
vi.mock('../../lib/db', () => ({
  dbGetGachaRecords: mocks.readChar,
  dbAcknowledgeUploads: mocks.acknowledge,
  dbGetWeaponRecords: () => Promise.resolve([]),
  dbSaveGachaRecords: mocks.merge,
  dbSaveWeaponRecords: mocks.merge,
}));
vi.mock('../../lib/storage', () => ({
  getAccounts: mocks.accounts,
  saveAccount: mocks.saveAccount,
  makeAccountKey: (_server: string, uid: string) => uid,
  parseAccountKey: () => null,
  getAccountRoleId: (account: { uid: string }) => account.uid,
  getAccountServerId: () => '1',
  getAccountHgUid: () => undefined,
  notifyStorageChange: vi.fn(),
}));

const previous = '2026-11-28T01:00:00.000Z';
const next = '2026-11-29T01:00:00.000Z';
const key = (account: string) => downloadCursorKey('cloud-user', account);
beforeEach(() => {
  localStorage.clear();
  mocks.readChar.mockResolvedValue([{ fetched_at: 0, upload_state: 'cloud:cloud-user' }]);
  saveSyncConfig({
    ...DEFAULT_SYNC_CONFIG,
    user: { id: 'cloud-user', email: 'test@example.com' },
    accessToken: 'token',
    refreshToken: 'refresh',
    lastCheckedAt: '2026-11-29T10:00:00.000Z',
  });
  mocks.status.mockResolvedValue({ accounts: [] });
  mocks.accounts.mockResolvedValue([{ uid: 'A' }, { uid: 'B' }]);
  mocks.download.mockResolvedValue({ records: [], total: 0, lastSyncAt: next });
  mocks.merge.mockResolvedValue(1);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  saveDownloadCursors({ [key('A')]: previous, [key('B')]: previous });
});
afterEach(cleanup);

it('discovers a cloud-only account even when local accounts already exist', async () => {
  mocks.accounts
    .mockResolvedValueOnce([{ uid: 'A' }])
    .mockResolvedValueOnce([{ uid: 'A' }, { uid: 'B' }]);
  mocks.status.mockResolvedValue({ accounts: [{ uid: 'B', region: '1' }] });
  const { result } = renderHook(useSyncAuth);
  await act(async () => {
    expect((await result.current.manualSync()).success).toBe(true);
  });
  expect(mocks.saveAccount).toHaveBeenCalledWith(
    expect.objectContaining({ uid: 'B', roleId: 'B', serverId: '1' }),
  );
  expect(mocks.download).toHaveBeenCalledWith(
    'token',
    expect.objectContaining({ uid: 'B', region: '1' }),
  );
});

it('does not restore an account deliberately removed from the local list', async () => {
  mocks.accounts.mockImplementation((includeRemoved = false) =>
    Promise.resolve(includeRemoved ? [{ uid: 'A' }, { uid: 'B' }] : [{ uid: 'A' }]),
  );
  mocks.status.mockResolvedValue({ accounts: [{ uid: 'B', region: '1' }] });
  const { result } = renderHook(useSyncAuth);
  await act(async () => {
    expect((await result.current.manualSync()).success).toBe(true);
  });
  expect(mocks.saveAccount).not.toHaveBeenCalled();
  expect(mocks.download).toHaveBeenCalledTimes(1);
  expect(mocks.download).toHaveBeenCalledWith('token', expect.objectContaining({ uid: 'A' }));
});

it('uses each account server cursor rather than the local upload clock', async () => {
  const { result } = renderHook(useSyncAuth);
  await act(async () => {
    expect((await result.current.manualSync()).success).toBe(true);
  });
  expect(mocks.download).toHaveBeenNthCalledWith(1, 'token', {
    uid: 'A',
    region: '1',
    since: previous,
  });
  expect(mocks.download).toHaveBeenNthCalledWith(2, 'token', {
    uid: 'B',
    region: '1',
    since: previous,
  });
  expect(getDownloadCursor(key('A'))).toBe(next);
  expect(getDownloadCursor(key('B'))).toBe(next);
});

it('keeps all cursors and full-download markers on a write failure, then retries successfully', async () => {
  markForceFullDownload('A');
  mocks.download.mockResolvedValue({
    records: [{ category: 'character', seqId: '42' }],
    total: 1,
    lastSyncAt: next,
  });
  mocks.merge.mockResolvedValueOnce(1).mockRejectedValueOnce(new Error('disk full'));
  const checkedAt = getSyncConfig().lastCheckedAt;
  const { result } = renderHook(useSyncAuth);
  await act(async () => {
    expect((await result.current.manualSync()).success).toBe(false);
  });
  expect(getDownloadCursor(key('A'))).toBe(previous);
  expect(getDownloadCursor(key('B'))).toBe(previous);
  expect(getSyncConfig().lastCheckedAt).toBe(checkedAt);
  expect(getSyncConfig().syncError).toBe('同步失败：disk full');
  expect(getForceFullDownloadUids().has('A')).toBe(true);
  expect(mocks.download).toHaveBeenNthCalledWith(1, 'token', { uid: 'A', region: '1' });
  await act(async () => {
    expect((await result.current.manualSync()).success).toBe(true);
  });
  expect(getDownloadCursor(key('A'))).toBe(next);
  expect(getForceFullDownloadUids().has('A')).toBe(false);
});

it('preserves string errors returned by the Tauri SQL plugin', async () => {
  mocks.download.mockResolvedValue({
    records: [{ category: 'character', seqId: '42' }],
    total: 1,
    lastSyncAt: next,
  });
  mocks.merge.mockRejectedValueOnce('error returned from database: disk is full');
  const { result } = renderHook(useSyncAuth);
  await act(async () => {
    expect((await result.current.manualSync()).success).toBe(false);
  });
  expect(getSyncConfig().syncError).toBe('同步失败：error returned from database: disk is full');
  expect(getDownloadCursor(key('A'))).toBe(previous);
});


it('uploads an old imported record exactly once across two successful syncs', async () => {
  const row = { char_id: 'fixture', record_uid: 'A_char_42', seq_id: '42', fetched_at: 200, upload_state: 'local:fixture' };
  mocks.accounts.mockResolvedValue([{ uid: 'A' }]);
  mocks.readChar.mockImplementation(() => Promise.resolve([{ ...row }]));
  mocks.upload.mockResolvedValue({ uploaded: 1, uploadedByCategory: { character: 1, weapon: 0 } });
  mocks.acknowledge.mockImplementation(() => { row.upload_state = 'cloud:cloud-user'; });
  const { result } = renderHook(useSyncAuth);
  for (let i = 0; i < 2; i++) await act(async () => { expect((await result.current.manualSync()).success).toBe(true); });
  expect(mocks.upload).toHaveBeenCalledTimes(1);
  expect(mocks.upload.mock.calls[0]?.[1]).toMatchObject({ records: [{ seqId: '42', fetchedAt: 200 }] });
});
