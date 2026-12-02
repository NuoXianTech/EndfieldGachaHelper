// @vitest-environment node
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import Database from '@tauri-apps/plugin-sql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dbAcknowledgeUploads, dbGetGachaRecords, dbSaveGachaRecords, dbSaveWeaponRecords, dbGetAccounts, dbRemoveAccount, dbSaveAccount, closeDB, getDB } from './db';
import type { CloudGachaRecord } from '@efgachahelper/shared';
import { cloudToDBGachaRecord, cloudToDBWeaponRecord } from '../hooks/sync/converters';
import { fetchAllCharPoolRecords, fetchAllWeaponPoolRecords, type FetchLike } from '../features/endfield/endfieldApi';
import { readRerunCounts, saveRerunCounts } from './rerunCounts';
import { addGachaRecords } from './storage/gachaRecords';
import { addWeaponRecords } from './storage/weaponRecords';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue('sqlite::memory:'),
}));

let sqlite: DatabaseSync;

// Execute production SQL against real in-memory SQLite, replacing only the IPC transport.
function bindings(values: unknown[]): Record<string, SQLInputValue> {
  return Object.fromEntries(
    values.map((value, index) => {
      if (
        value !== null &&
        typeof value !== 'string' &&
        typeof value !== 'number' &&
        typeof value !== 'bigint'
      ) {
        throw new Error('Unsupported SQLite test parameter');
      }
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
    const rows = values.length ? statement.all(bindings(values)) : statement.all();
    return Promise.resolve(rows as T);
  });
  vi.spyOn(adapter, 'execute').mockImplementation((sql, values = []) => {
    const statement = sqlite.prepare(sql);
    const result = values.length ? statement.run(bindings(values)) : statement.run();
    return Promise.resolve({ rowsAffected: Number(result.changes) });
  });
  vi.spyOn(adapter, 'close').mockImplementation(() => {
    sqlite.close();
    return Promise.resolve(true);
  });
  await getDB();
  sqlite.exec(
    "INSERT INTO accounts (uid, channel_name, roles, added_at) VALUES ('A', 'test', '[]', 0), ('B', 'test', '[]', 0), ('C', 'test', '[]', 0)",
  );
});

afterEach(async () => {
  await closeDB();
});

it('adds missing unique indexes to an existing database before merging cloud records', async () => {
  const original = cloudToDBGachaRecord(cloudRecord, 'A');
  const weapon = cloudToDBWeaponRecord({ ...cloudRecord, category: 'weapon' }, 'A');
  await dbSaveGachaRecords([original]);
  await dbSaveWeaponRecords([weapon]);
  sqlite.exec('DROP INDEX idx_gacha_uid_seq; DROP INDEX idx_weapon_uid_seq;');
  await expect(dbSaveGachaRecords([original])).rejects.toThrow('ON CONFLICT');

  // Reopen the same persisted database, as on the next application launch.
  const database = await getDB();
  vi.spyOn(database, 'close').mockResolvedValueOnce(true);
  await closeDB();
  await getDB();

  expect(await dbSaveGachaRecords([{ ...original, char_name: 'corrected' }])).toBe(1);
  expect(await dbSaveWeaponRecords([{ ...weapon, weapon_name: 'corrected' }])).toBe(1);
  expect(sqlite.prepare('SELECT count(*) AS n FROM gacha_records').get()).toEqual({ n: 1 });
  expect(sqlite.prepare('SELECT count(*) AS n FROM weapon_records').get()).toEqual({ n: 1 });
  expect(await dbSaveGachaRecords([{ ...original, char_name: 'corrected' }])).toBe(0);
  expect(await dbSaveWeaponRecords([{ ...weapon, weapon_name: 'corrected' }])).toBe(0);
});

const cloudRecord: CloudGachaRecord = {
  recordUid: 'remote-id',
  category: 'character',
  poolId: 'pool',
  poolName: 'pool',
  itemId: 'item',
  itemName: 'original',
  rarity: 5,
  isNew: false,
  isFree: false,
  gachaTs: '1',
  seqId: '42',
  fetchedAt: 1000,
};

it('removes an account from the list while retaining its records for rebinding', async () => {
  await dbSaveGachaRecords([cloudToDBGachaRecord(cloudRecord, 'A')]);
  await dbSaveWeaponRecords([cloudToDBWeaponRecord({ ...cloudRecord, category: 'weapon' }, 'A')]);
  expect(() => sqlite.prepare("DELETE FROM accounts WHERE uid = 'A'").run()).toThrow('FOREIGN KEY');

  await dbRemoveAccount('A');
  expect((await dbGetAccounts()).map(account => account.uid).sort()).toEqual(['B', 'C']);
  expect(sqlite.prepare("SELECT count(*) AS n FROM gacha_records WHERE uid = 'A'").get()).toEqual({ n: 1 });
  expect(sqlite.prepare("SELECT count(*) AS n FROM weapon_records WHERE uid = 'A'").get()).toEqual({ n: 1 });
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);

  const database = await getDB();
  vi.spyOn(database, 'close').mockResolvedValueOnce(true);
  await closeDB();
  expect((await dbGetAccounts()).map(account => account.uid).sort()).toEqual(['B', 'C']);
  expect((await dbGetAccounts(true)).map(account => account.uid).sort()).toEqual(['A', 'B', 'C']);

  await dbSaveAccount({ uid: 'A', hg_uid: '123', provider: 'hypergryph', channel_name: 'rebound', roles: '[]', added_at: 1 });
  expect((await dbGetAccounts()).find(account => account.uid === 'A')?.channel_name).toBe('rebound');
  expect(sqlite.prepare("SELECT count(*) AS n FROM gacha_records WHERE uid = 'A'").get()).toEqual({ n: 1 });
});

it('upgrades existing account tables without deleting accounts or their records', async () => {
  await dbSaveGachaRecords([cloudToDBGachaRecord(cloudRecord, 'A')]);
  sqlite.exec('ALTER TABLE accounts DROP COLUMN removed');
  const database = await getDB();
  vi.spyOn(database, 'close').mockResolvedValueOnce(true);
  await closeDB();

  expect(await dbGetAccounts()).toHaveLength(3);
  await dbRemoveAccount('A');
  expect(await dbGetAccounts()).toHaveLength(2);
  expect(sqlite.prepare("SELECT count(*) AS n FROM gacha_records WHERE uid = 'A'").get()).toEqual({ n: 1 });
});

describe('record persistence', () => {
  it.each(['character', 'weapon'] as const)(
    'saves %s pulls beyond a reward at position 62 without violating required columns',
    async category => {
      const rows = Array.from({ length: 65 }, (_, index) => ({
        seqId: String(65 - index), poolId: 'special_fixture', poolName: 'Fixture',
        gachaTs: '1',
        ...(index === 61
          ? { kind: category === 'character' ? 'gift_intel_book' : 'gift_weapon_box', nameText: 'Reward' }
          : { kind: 'gacha', rarity: 4, isNew: false, ...(category === 'character'
            ? { charId: 'char_fixture', charName: 'Character', isFree: false }
            : { weaponId: 'weapon_fixture', weaponName: 'Weapon', weaponType: 'Sword' }) }),
      }));
      const fetcher: FetchLike = input => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        const cursor = url.searchParams.get('seq_id');
        const offset = cursor ? rows.findIndex(row => row.seqId === cursor) + 1 : 0;
        return Promise.resolve(Response.json({
          code: 0, data: { list: rows.slice(offset, offset + 5), hasMore: offset + 5 < rows.length },
        }));
      };
      const options = { fetcher, minDelayMs: 0, maxDelayMs: 0 };
      const save = category === 'character'
        ? async () => addGachaRecords('A', await fetchAllCharPoolRecords('fixture', 'E_CharacterGachaPoolType_Special', options))
        : async () => addWeaponRecords('A', await fetchAllWeaponPoolRecords('fixture', undefined, options));
      expect(await save()).toBe(64);
      expect(await save()).toBe(0);
      const table = category === 'character' ? 'gacha_records' : 'weapon_records';
      expect(sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 64 });
      expect(sqlite.prepare(`SELECT seq_id FROM ${table} WHERE seq_id = '1'`).get()).toEqual({ seq_id: '1' });
    },
  );

  it.each(['character', 'weapon'] as const)(
    'applies %s corrections once and keeps game accounts isolated',
    async (category) => {
      const convert = category === 'character' ? cloudToDBGachaRecord : cloudToDBWeaponRecord;
      const save = (records: Array<ReturnType<typeof convert>>) =>
        category === 'character'
          ? dbSaveGachaRecords(records as ReturnType<typeof cloudToDBGachaRecord>[])
          : dbSaveWeaponRecords(records as ReturnType<typeof cloudToDBWeaponRecord>[]);
      const original = convert({ ...cloudRecord, category }, 'A');
      const other = convert({ ...cloudRecord, category }, 'B');
      expect(await save([original])).toBe(1);
      expect(await save([other])).toBe(1);
      expect(await save([original])).toBe(0);
      const corrected = convert(
        { ...cloudRecord, category, itemName: 'corrected', rarity: 6 },
        'A',
      );
      expect(await save([corrected])).toBe(1);
      expect(await save([corrected])).toBe(0);
      const table = category === 'character' ? 'gacha_records' : 'weapon_records';
      const name = category === 'character' ? 'char_name' : 'weapon_name';
      expect(
        sqlite.prepare(`SELECT uid, ${name} AS name, rarity FROM ${table} ORDER BY uid`).all(),
      ).toEqual([
        { uid: 'A', name: 'corrected', rarity: 6 },
        { uid: 'B', name: 'original', rarity: 5 },
      ]);
    },
  );

  it('rejects cross-account record IDs and propagates database write failures', async () => {
    const save = dbSaveGachaRecords;
    const original = cloudToDBGachaRecord(cloudRecord, 'A');
    await save([original]);
    await expect(save([{ ...original, uid: 'B' }])).rejects.toThrow();
    sqlite.exec(
      "CREATE TRIGGER fail_cloud_write BEFORE UPDATE ON gacha_records BEGIN SELECT RAISE(ABORT, 'write failed'); END",
    );
    await expect(save([{ ...original, rarity: 6 }])).rejects.toThrow('write failed');
    expect(sqlite.prepare('SELECT uid, rarity FROM gacha_records').get()).toEqual({
      uid: 'A',
      rarity: 5,
    });
  });
});

it.each(['character', 'weapon'] as const)(
  'enforces %s identity at insertion without cleanup',
  async (category) => {
    const convert = category === 'character' ? cloudToDBGachaRecord : cloudToDBWeaponRecord;
    const save = (records: Array<ReturnType<typeof convert>>) =>
      category === 'character'
        ? dbSaveGachaRecords(records as ReturnType<typeof cloudToDBGachaRecord>[])
        : dbSaveWeaponRecords(records as ReturnType<typeof cloudToDBWeaponRecord>[]);
    const original = convert({ ...cloudRecord, category }, 'A');
    await save([original]);
    expect(await save([{ ...original, record_uid: 'different-id', fetched_at: 2000 }])).toBe(0);
    const table = category === 'character' ? 'gacha_records' : 'weapon_records';
    expect(sqlite.prepare('SELECT count(*) AS n FROM ' + table).get()).toEqual({ n: 1 });
    expect(() =>
      sqlite.prepare('INSERT INTO ' + table + ' SELECT * FROM ' + table).run(),
    ).toThrow();
  },
);

it('keeps last official counts across reopen, overlapping syncs, empty responses and account switches', async () => {
  const row = { poolId: 'rerun_fixture', poolName: 'Fixture', totalPullCount: 30 };
  await saveRerunCounts('A', 'weapon', [row], 200);
  await saveRerunCounts('A', 'weapon', [{ ...row, totalPullCount: 10 }], 100);
  await saveRerunCounts('A', 'weapon', [], 300);
  await saveRerunCounts('A', 'character', [{ ...row, totalPullCount: 0 }], 200);
  await saveRerunCounts('B', 'weapon', [{ ...row, totalPullCount: 70 }], 200);
  const db = await getDB();
  vi.spyOn(db, 'close').mockResolvedValueOnce(true);
  await closeDB();
  expect(await readRerunCounts('A')).toEqual([
    { ...row, category: 'character', fetchedAt: 200, totalPullCount: 0 },
    { ...row, category: 'weapon', fetchedAt: 200 },
  ]);
  expect((await readRerunCounts('B')).map(entry => entry.totalPullCount)).toEqual([70]);
});


it('upgrades existing rows and prevents stale upload receipts or downloads from losing a concurrent edit', async () => {
  const original = cloudToDBGachaRecord(cloudRecord, 'A');
  await dbSaveGachaRecords([original]);
  // Reopen a database created without the new column, with a real record present.
  sqlite.exec('ALTER TABLE gacha_records DROP COLUMN upload_state; ALTER TABLE weapon_records DROP COLUMN upload_state');
  const database = await getDB();
  vi.spyOn(database, 'close').mockResolvedValueOnce(true);
  await closeDB();
  const [legacy] = await dbGetGachaRecords('A');
  expect(legacy?.upload_state).toBeNull();
  await dbSaveGachaRecords([{ ...original, char_name: 'local edit' }]);
  const pending = await dbGetGachaRecords('A');
  await dbAcknowledgeUploads('A', 'user', 'character', [legacy!]);
  await dbSaveGachaRecords([original], 'user');
  expect(await dbGetGachaRecords('A')).toEqual(pending);
  await dbSaveGachaRecords([{ ...original, char_name: 'newer local edit' }]);
  await dbAcknowledgeUploads('A', 'user', 'character', pending);
  expect((await dbGetGachaRecords('A'))[0]?.upload_state).toMatch(/^local:/);
});
