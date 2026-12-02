// @vitest-environment node
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import Database from '@tauri-apps/plugin-sql';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeDB, getDB, dbRemoveAccount } from '../db';
import { readRerunCounts, saveRerunCounts } from '../rerunCounts';
import { getAccounts } from './accounts';
import { syncApi } from '../syncApi';
import { syncAccountRecords } from '../../hooks/sync/accountRecords';
import { exportData, importData } from './exportJson';
import { exportAllRecordsToCSV, importRecordsFromCSV } from './exportCsv';
import { clearGachaRecords, getGachaRecords } from './gachaRecords';
import { clearWeaponRecords, getWeaponRecords } from './weaponRecords';
import type { ExportDataV2 } from './types';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue('sqlite::memory:') }));
let sqlite: DatabaseSync;

function bindings(values: unknown[]): Record<string, SQLInputValue> {
  return Object.fromEntries(
    values.map((value, index) => {
      if (
        value !== null &&
        typeof value !== 'string' &&
        typeof value !== 'number' &&
        typeof value !== 'bigint'
      )
        throw new Error('Unsupported SQLite parameter');
      return [`$${index + 1}`, value];
    }),
  );
}

beforeEach(async () => {
  sqlite = new DatabaseSync(':memory:');
  const adapter = new Database('sqlite::memory:');
  vi.spyOn(Database, 'load').mockResolvedValue(adapter);
  vi.spyOn(adapter, 'select').mockImplementation(<T>(sql: string, values: unknown[] = []) => {
    const statement = sqlite.prepare(sql);
    return Promise.resolve(
      (values.length ? statement.all(bindings(values)) : statement.all()) as T,
    );
  });
  vi.spyOn(adapter, 'execute').mockImplementation((sql, values = []) => {
    const statement = sqlite.prepare(sql);
    const result = values.length ? statement.run(bindings(values)) : statement.run();
    return Promise.resolve({ rowsAffected: Number(result.changes) });
  });
  vi.spyOn(adapter, 'close').mockResolvedValue(true);
  await getDB();
});
afterEach(async () => {
  await closeDB();
  sqlite.close();
});

const backup: ExportDataV2 = {
  schemaVersion: 2,
  exportedAt: 100,
  accounts: [
    {
      uid: '1:100',
      roleId: '100',
      serverId: '1',
      provider: 'hypergryph',
      channelName: 'test',
      roles: [],
      addedAt: 100,
    },
  ],
  records: [
    {
      uid: '1:100',
      recordUid: '1:100_char_9007199254740993001',
      category: 'character',
      poolId: 'special_1',
      poolName: '限定寻访',
      charId: 'operator',
      charName: '测试,干员',
      rarity: 6,
      isNew: true,
      isFree: true,
      gachaTs: '1700000000000',
      seqId: '9007199254740993001',
      fetchedAt: 200,
    },
  ],
  weaponRecords: [
    {
      uid: '1:100',
      recordUid: '1:100_weapon_9007199254740993001',
      category: 'weapon',
      poolId: 'weaponbox_1',
      poolName: '武器申领',
      weaponId: 'weapon',
      weaponName: '测试武器',
      weaponType: 'Sword',
      rarity: 5,
      isNew: false,
      gachaTs: '1700000000000',
      seqId: '9007199254740993001',
      fetchedAt: 200,
    },
  ],
};

it('round-trips native JSON backups and deduplicates both record categories', async () => {
  expect(await importData(backup)).toEqual({ accounts: 1, charRecords: 1, weaponRecords: 1 });
  const exported = await exportData();
  expect(exported.schemaVersion).toBe(3);
  expect(exported.accounts.map((account) => account.uid)).toEqual(['1:100']);
  expect(exported.records).toEqual(backup.records);
  expect(exported.weaponRecords).toEqual(backup.weaponRecords);
  expect(await importData(exported)).toEqual({ accounts: 1, charRecords: 0, weaponRecords: 0 });
});

it('backs up removed account ownership so retained records can be restored', async () => {
  await importData(backup);
  await dbRemoveAccount('1:100');
  const exported = await exportData();
  expect(exported.accounts.map(account => account.uid)).toEqual(['1:100']);
  expect(exported.records).toEqual(backup.records);
  expect(exported.weaponRecords).toEqual(backup.weaponRecords);

  sqlite.exec('DELETE FROM gacha_records; DELETE FROM weapon_records; DELETE FROM accounts;');
  await importData(exported);
  expect(await getGachaRecords('1:100')).toEqual(backup.records);
  expect(await getWeaponRecords('1:100')).toEqual(backup.weaponRecords);
});

it('restores both categories from native CSV while preserving long IDs and free-pull flags', async () => {
  await importData(backup);
  const csv = await exportAllRecordsToCSV();
  await clearGachaRecords('1:100');
  await clearWeaponRecords('1:100');
  expect(await importRecordsFromCSV(csv)).toEqual({ charRecords: 1, weaponRecords: 1, errors: [] });
  expect(await getGachaRecords()).toEqual(backup.records);
  expect(await getWeaponRecords()).toEqual(backup.weaponRecords);
  expect(await importRecordsFromCSV(csv)).toEqual({ charRecords: 0, weaponRecords: 0, errors: [] });
});

it('keeps records from different accounts separate even when their sequence IDs match', async () => {
  await importData(backup);
  const other: ExportDataV2 = {
    ...backup,
    accounts: backup.accounts.map((account) => ({ ...account, uid: '1:200', roleId: '200' })),
    records: backup.records.map((record) => ({
      ...record,
      uid: '1:200',
      recordUid: `1:200_char_${record.seqId}`,
    })),
    weaponRecords: backup.weaponRecords.map((record) => ({
      ...record,
      uid: '1:200',
      recordUid: `1:200_weapon_${record.seqId}`,
    })),
  };
  await importData(other);
  expect(await getGachaRecords('1:100')).toEqual(backup.records);
  expect(await getGachaRecords('1:200')).toEqual(other.records);
  expect(await getWeaponRecords()).toHaveLength(2);
});

it('uses only native fields and can still read databases with additional optional columns', async () => {
  for (const table of ['gacha_records', 'weapon_records']) {
    expect(sqlite.prepare(`PRAGMA table_info(${table})`).all().map(col => col.name)).toContain('upload_state');
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN retired_note TEXT`);
  }
  await importData(backup);
  sqlite.exec("UPDATE gacha_records SET retired_note = 'older installation'");
  expect((await exportData()).records).toEqual(backup.records);
  expect((await exportData()).weaponRecords).toEqual(backup.weaponRecords);
});


it('round-trips a hidden account and the official counts including their timestamps', async () => {
  const uid = '1:100';
  await importData(backup);
  await dbRemoveAccount(uid);
  const row = { poolId: 'rerun_fixture', poolName: 'Fixture', totalPullCount: 30 };
  await saveRerunCounts(uid, 'weapon', [row], 700);
  const file = JSON.parse(JSON.stringify(await exportData())) as Awaited<ReturnType<typeof exportData>>;
  sqlite.exec('DELETE FROM rerun_counts; DELETE FROM gacha_records; DELETE FROM weapon_records; DELETE FROM accounts');
  await importData(file);
  expect(await getAccounts()).toHaveLength(0);
  expect(await getAccounts(true)).toHaveLength(1);
  expect(await readRerunCounts(uid)).toEqual([{ ...row, category: 'weapon', fetchedAt: 700 }]);
  expect(await getGachaRecords(uid)).toEqual(backup.records);
});


it('uploads restored history after retry, and reconciles pre-upgrade rows without overwriting a cloud correction', async () => {
  await importData(backup);
  const uid = '1:100';
  // Simulate a persisted record from the pre-receipt schema.
  sqlite.exec('UPDATE weapon_records SET upload_state = NULL');
  const options = { uid, cloudUid: '100', region: '1', cloudUser: 'cloud', accessToken: 'fixture',
    forceFullDownload: false, serverCursor: '2026-01-02T00:00:00.000Z', legacyCutoff: 300 };
  const remoteWeapon = { recordUid: 'remote', category: 'weapon' as const, seqId: backup.weaponRecords[0]!.seqId,
    poolId: 'weaponbox_fixture', poolName: 'Remote', itemId: 'weapon', itemName: 'Cloud correction', rarity: 6,
    isNew: false, gachaTs: '1', fetchedAt: 210, weaponType: 'sword' };
  const download = vi.spyOn(syncApi, 'downloadRecords').mockResolvedValue({ records: [remoteWeapon], total: 1, lastSyncAt: '2026-01-03T00:00:00.000Z' });
  const upload = vi.spyOn(syncApi, 'uploadRecords').mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ uploaded: 1, skipped: 0, total: 1, uploadedByCategory: { character: 1, weapon: 0 } });
  await expect(syncAccountRecords(options)).rejects.toThrow('offline');
  expect(download.mock.calls[0]?.[1]).not.toHaveProperty('since');
  const recovered = await syncAccountRecords(options);
  expect(recovered.uploaded).toEqual({ characters: 1, weapons: 0 });
  expect(upload.mock.calls[1]?.[1].records.map(record => [record.category, record.fetchedAt])).toEqual([['character', 200]]);
  expect((await getWeaponRecords(uid))[0]?.weaponName).toBe('Cloud correction');
  await importData(backup);
  await syncAccountRecords(options);
  expect(upload).toHaveBeenCalledTimes(2);
  expect(download.mock.calls.at(-1)?.[1].since).toBe(options.serverCursor);
});

it('keeps local visibility and newer official counts when merging historical backups', async () => {
  await importData(backup);
  const uid = '1:100';
  const row = { poolId: 'rerun_fixture', poolName: 'Fixture', totalPullCount: 0 };
  await saveRerunCounts(uid, 'character', [row], 100);
  const old = await exportData();
  await dbRemoveAccount(uid);
  await saveRerunCounts(uid, 'character', [{ ...row, totalPullCount: 17 }], 500);
  await importData(old);
  await importData({ schemaVersion: 1, accounts: backup.accounts, records: backup.records, exportedAt: 0 });
  expect(await getAccounts()).toHaveLength(0);
  expect(await readRerunCounts(uid)).toEqual([{ ...row, category: 'character', totalPullCount: 17, fetchedAt: 500 }]);
});
