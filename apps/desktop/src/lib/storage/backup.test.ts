// @vitest-environment node
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import Database from '@tauri-apps/plugin-sql';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeDB, getDB, dbRemoveAccount } from '../db';
import { exportData, importData } from './exportJson';
import { exportAllRecordsToCSV, importRecordsFromCSV } from './exportCsv';
import { clearGachaRecords, getGachaRecords } from './gachaRecords';
import { clearWeaponRecords, getWeaponRecords } from './weaponRecords';
import type { ExportData } from './types';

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

const backup: ExportData = {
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
  expect(exported.schemaVersion).toBe(2);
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
  const other: ExportData = {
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
    expect(sqlite.prepare(`PRAGMA table_info(${table})`).all()).toHaveLength(13);
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN retired_note TEXT`);
  }
  await importData(backup);
  sqlite.exec("UPDATE gacha_records SET retired_note = 'older installation'");
  expect((await exportData()).records).toEqual(backup.records);
  expect((await exportData()).weaponRecords).toEqual(backup.weaponRecords);
});
