// @vitest-environment node
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import Database from '@tauri-apps/plugin-sql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanupLocalDuplicates, closeDB, getDB } from './db';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue('sqlite::memory:'),
}));

let sqlite: DatabaseSync;

// Execute production SQL against real in-memory SQLite, replacing only the IPC transport.
function bindings(values: unknown[]): Record<string, SQLInputValue> {
  return Object.fromEntries(values.map((value, index) => {
    if (value !== null && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') {
      throw new Error('Unsupported SQLite test parameter');
    }
    return [`$${index + 1}`, value];
  }));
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
  sqlite.exec("INSERT INTO accounts (uid, channel_name, roles, added_at) VALUES ('A', 'test', '[]', 0), ('B', 'test', '[]', 0), ('C', 'test', '[]', 0)");
});

afterEach(async () => { await closeDB(); });

type RecordTable = 'gacha_records' | 'weapon_records';

function insertRecord(table: RecordTable, recordUid: string, uid: string, seqId: string) {
  const itemColumns = table === 'gacha_records' ? 'char_id, char_name, is_free' : 'weapon_id, weapon_name, weapon_type';
  sqlite.prepare(`
    INSERT INTO ${table} (record_uid, uid, pool_id, pool_name, ${itemColumns}, rarity, is_new, gacha_ts, seq_id, fetched_at)
    VALUES (?, ?, 'pool', 'pool', 'item', 'item', 0, 6, 0, '1', ?, 1)
  `).run(recordUid, uid, seqId);
}

function records(table: RecordTable) {
  return sqlite.prepare(`SELECT uid, seq_id, record_uid FROM ${table} ORDER BY uid, seq_id, record_uid`).all();
}

describe('cleanupLocalDuplicates', () => {
  it.each(['gacha_records', 'weapon_records'] as const)('preserves other accounts when deduplicating %s', async (table) => {
    insertRecord(table, 'a-old', 'A', '42');
    insertRecord(table, 'a-new', 'A', '42');
    insertRecord(table, 'b-valid', 'B', '42');
    insertRecord(table, 'a-other-sequence', 'A', '43');

    const result = await cleanupLocalDuplicates();

    expect(result).toEqual({ charDeleted: table === 'gacha_records' ? 1 : 0, weaponDeleted: table === 'weapon_records' ? 1 : 0 });
    expect(records(table)).toEqual([
      { uid: 'A', seq_id: '42', record_uid: 'a-new' },
      { uid: 'A', seq_id: '43', record_uid: 'a-other-sequence' },
      { uid: 'B', seq_id: '42', record_uid: 'b-valid' },
    ]);
    expect(await cleanupLocalDuplicates()).toEqual({ charDeleted: 0, weaponDeleted: 0 });
  });

  it('deduplicates each account and category independently', async () => {
    for (const table of ['gacha_records', 'weapon_records'] as const) {
      for (const uid of ['A', 'B']) {
        insertRecord(table, `${uid}-1`, uid, '42');
        insertRecord(table, `${uid}-2`, uid, '42');
      }
      insertRecord(table, 'C-valid', 'C', '42');
    }

    expect(await cleanupLocalDuplicates()).toEqual({ charDeleted: 2, weaponDeleted: 2 });
    for (const table of ['gacha_records', 'weapon_records'] as const) {
      expect(records(table)).toEqual([
        { uid: 'A', seq_id: '42', record_uid: 'A-1' },
        { uid: 'B', seq_id: '42', record_uid: 'B-1' },
        { uid: 'C', seq_id: '42', record_uid: 'C-valid' },
      ]);
    }
  });

  it('leaves an empty database and shared sequence IDs without duplicates unchanged', async () => {
    expect(await cleanupLocalDuplicates()).toEqual({ charDeleted: 0, weaponDeleted: 0 });
    for (const table of ['gacha_records', 'weapon_records'] as const) {
      insertRecord(table, 'a-only', 'A', '42');
      insertRecord(table, 'b-only', 'B', '42');
    }
    expect(await cleanupLocalDuplicates()).toEqual({ charDeleted: 0, weaponDeleted: 0 });
    expect(records('gacha_records')).toHaveLength(2);
    expect(records('weapon_records')).toHaveLength(2);
  });
});
