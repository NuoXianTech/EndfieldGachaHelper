// @vitest-environment node
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import Database from '@tauri-apps/plugin-sql';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeDB, getDB } from '../db';
import { getAccounts } from '../storage/accounts';
import { getGachaRecords } from '../storage/gachaRecords';
import { exportEndfield, importEndfieldJSON } from './index';
import fixture from './fixtures/endfield-gacha.json';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue('sqlite::memory:') }));
vi.mock('../poolCatalog', () => ({ getPoolContext: vi.fn(), loadPoolConfig: vi.fn() }));

let sqlite: DatabaseSync;
let adapter: Database;
let failWeapons = false;

function bindings(values: unknown[]): Record<string, SQLInputValue> {
  return Object.fromEntries(values.map((value, index) => {
    if (value !== null && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') throw new Error('Unsupported SQLite parameter');
    return [`$${index + 1}`, value];
  }));
}

beforeEach(async () => {
  failWeapons = false;
  sqlite = new DatabaseSync(':memory:');
  adapter = new Database('sqlite::memory:');
  vi.spyOn(Database, 'load').mockResolvedValue(adapter);
  vi.spyOn(adapter, 'select').mockImplementation(<T>(sql: string, values: unknown[] = []) => {
    const statement = sqlite.prepare(sql);
    return Promise.resolve((values.length ? statement.all(bindings(values)) : statement.all()) as T);
  });
  vi.spyOn(adapter, 'execute').mockImplementation((sql, values = []) => {
    if (failWeapons && sql.includes('INSERT OR IGNORE INTO weapon_records')) return Promise.reject(new Error('disk full'));
    const statement = sqlite.prepare(sql);
    const result = values.length ? statement.run(bindings(values)) : statement.run();
    return Promise.resolve({ rowsAffected: Number(result.changes) });
  });
  vi.spyOn(adapter, 'close').mockResolvedValue(true);
  await getDB();
});

afterEach(async () => { await closeDB(); sqlite.close(); });

it('imports into real SQLite, persists metadata, deduplicates, and exports a compatible JSON', async () => {
  expect(await importEndfieldJSON(fixture)).toEqual({ accounts: 1, charRecords: 2, weaponRecords: 1, duplicates: 0, skippedRewards: 1 });
  const account = (await getAccounts())[0]!;
  expect(account.uid).toBe('1:20002');
  expect((await getGachaRecords(account.uid)).find(record => record.seqId.endsWith('124'))?.metadata?.poolVersion).toBe(2);
  // Also deduplicate old records whose recordUid differs from the current convention.
  sqlite.exec("UPDATE gacha_records SET record_uid = 'legacy-' || seq_id");
  expect(await importEndfieldJSON(fixture)).toEqual({ accounts: 0, charRecords: 0, weaponRecords: 0, duplicates: 3, skippedRewards: 1 });
  const output = await exportEndfield(account, 'json');
  expect(output.filename).toBe('10001_20002.json');
  const json = JSON.parse(String(output.contents)) as typeof fixture;
  expect(json.character.E_CharacterGachaPoolType_Rerun).toEqual(fixture.character.E_CharacterGachaPoolType_Rerun.slice(0, 2));
  expect(json.weapon).toEqual(fixture.weapon);
});

it('keeps accounts and categories separate even when they share identical sequences', async () => {
  await importEndfieldJSON(fixture);
  const overseas = structuredClone(fixture); overseas.account.provider = 'gryphline';
  const result = await importEndfieldJSON(overseas);
  expect(result.charRecords).toBe(2);
  expect(result.weaponRecords).toBe(1);
  expect((await getAccounts()).map(account => account.uid).sort()).toEqual(['1:20002', 'gryphline@1:20002']);
  expect((await getGachaRecords()).length).toBe(4);
});

it('validates the complete file and conflicts before creating accounts or saving any records', async () => {
  const malformed = structuredClone(fixture);
  malformed.weapon.rerun_wpn_tangtang[0]!.weaponId = '';
  await expect(importEndfieldJSON(malformed)).rejects.toThrow('weaponId');
  expect(await getAccounts()).toEqual([]);
  await importEndfieldJSON(fixture);
  const conflicting = structuredClone(fixture);
  conflicting.character.E_CharacterGachaPoolType_Rerun[0]!.charId = 'wrong-item';
  conflicting.weapon.rerun_wpn_tangtang[0]!.seqId = '9999999999999999999';
  await expect(importEndfieldJSON(conflicting)).rejects.toThrow('conflict');
  expect(sqlite.prepare('SELECT COUNT(*) AS total FROM weapon_records').get()?.total).toBe(1);
});

it('reports write failures and can safely retry a partially saved import', async () => {
  failWeapons = true;
  await expect(importEndfieldJSON(fixture)).rejects.toThrow('disk full');
  failWeapons = false;
  expect(await importEndfieldJSON(fixture)).toMatchObject({ charRecords: 0, weaponRecords: 1, duplicates: 2 });
  expect(sqlite.prepare('SELECT COUNT(*) AS total FROM gacha_records').get()?.total).toBe(2);
});

it('adds optional metadata columns to existing databases without deleting records', async () => {
  await importEndfieldJSON(fixture);
  sqlite.exec('ALTER TABLE gacha_records DROP COLUMN transfer_metadata');
  sqlite.exec('ALTER TABLE weapon_records DROP COLUMN transfer_metadata');
  await closeDB();
  await getDB();
  expect((await getGachaRecords('1:20002')).length).toBe(2);
  expect(sqlite.prepare('PRAGMA table_info(gacha_records)').all().some(column => column.name === 'transfer_metadata')).toBe(true);
  expect(sqlite.prepare('PRAGMA table_info(weapon_records)').all().some(column => column.name === 'transfer_metadata')).toBe(true);
});

it('enriches already imported records and account identity without creating duplicates', async () => {
  await importEndfieldJSON(fixture);
  sqlite.exec('UPDATE accounts SET hg_uid = NULL');
  sqlite.exec("UPDATE gacha_records SET transfer_metadata = '{\"groupKey\":\"E_CharacterGachaPoolType_Rerun\"}', record_uid = 'legacy-' || seq_id");
  sqlite.exec('UPDATE weapon_records SET transfer_metadata = NULL');
  expect(await importEndfieldJSON(fixture)).toMatchObject({ charRecords: 0, weaponRecords: 0, duplicates: 3 });
  const account = (await getAccounts())[0]!;
  expect(account.hgUid).toBe('10001');
  const output = await exportEndfield(account, 'json');
  const json = JSON.parse(String(output.contents)) as typeof fixture;
  expect(json.character.E_CharacterGachaPoolType_Rerun).toEqual(fixture.character.E_CharacterGachaPoolType_Rerun.slice(0, 2));
  expect(json.weapon).toEqual(fixture.weapon);
});

it('stops conflicting versions and login IDs before adding records or changing metadata', async () => {
  await importEndfieldJSON(fixture);
  const conflicting = structuredClone(fixture);
  conflicting.character.E_CharacterGachaPoolType_Rerun[0]!.poolVersion = 3;
  conflicting.weapon.rerun_wpn_tangtang[0]!.seqId = '9999999999999999999';
  await expect(importEndfieldJSON(conflicting)).rejects.toThrow('poolVersion');
  expect(sqlite.prepare('SELECT COUNT(*) AS total FROM weapon_records').get()?.total).toBe(1);
  expect((await getGachaRecords('1:20002')).find(record => record.seqId.endsWith('124'))?.metadata?.poolVersion).toBe(2);
  const wrongAccount = structuredClone(fixture);
  wrongAccount.account.uid = '77777';
  await expect(importEndfieldJSON(wrongAccount)).rejects.toThrow('accountMismatch');
  expect((await getAccounts())[0]?.hgUid).toBe('10001');
});

it('keeps records accessible when optional transfer metadata is corrupt', async () => {
  await importEndfieldJSON(fixture);
  sqlite.exec("UPDATE gacha_records SET transfer_metadata = 'invalid json'");
  expect((await getGachaRecords('1:20002')).length).toBe(2);
  await importEndfieldJSON(fixture);
  expect((await getGachaRecords('1:20002')).find(record => record.seqId.endsWith('124'))?.metadata?.poolVersion).toBe(2);
});
