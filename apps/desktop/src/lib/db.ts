/**
 * SQLite 数据库管理
 * 使用 Tauri SQL 插件进行本地数据持久化
 */

import Database from '@tauri-apps/plugin-sql';
import { invoke } from '@tauri-apps/api/core';

// 数据库实例
let db: Database | null = null;
let opening: Promise<Database> | null = null;

// 数据库路径（延迟初始化）
let dbPath: string | null = null;

/**
 * 获取数据库路径
 *
 * 由 Rust 端 `prepare_db_path` 命令统一处理：
 * 1. 在 exe 所在目录下创建 userdata/ 文件夹
 * 2. 首次运行时自动从旧版默认位置（$APPDATA）迁移数据库
 * 3. 返回 sqlite: 连接字符串
 *
 * 所有文件系统操作在 Rust 端完成，不受前端 FS 插件 scope 限制。
 */
async function getDbPath(): Promise<string> {
  if (dbPath) return dbPath;
  dbPath = await invoke<string>('prepare_db_path');
  return dbPath;
}

/**
 * 获取数据库实例
 */
export async function getDB(): Promise<Database> {
  if (db) return db;
  if (!opening) {
    opening = (async () => {
      const database = await Database.load(await getDbPath());
      try {
        await initTables(database);
        db = database;
        return database;
      } catch (error) {
        await database.close();
        throw error;
      }
    })().finally(() => {
      opening = null;
    });
  }
  return opening;
}

/**
 * 初始化数据库表结构
 */
async function initTables(db: Database): Promise<void> {
  // 账号表
  await db.execute(`
    CREATE TABLE IF NOT EXISTS accounts (
      uid TEXT PRIMARY KEY,
      hg_uid TEXT,
      provider TEXT,
      channel_name TEXT NOT NULL,
      roles TEXT NOT NULL,
      added_at INTEGER NOT NULL,
      removed INTEGER NOT NULL DEFAULT 0
    )
  `);
  // 已有数据库也需要支持移除绑定；保留父记录以保护抽卡历史的外键。
  const accountColumns = await db.select<Array<{ name: string }>>('PRAGMA table_info(accounts)');
  if (!accountColumns.some(column => column.name === 'removed')) {
    await db.execute('ALTER TABLE accounts ADD COLUMN removed INTEGER NOT NULL DEFAULT 0');
  }

  // 角色抽卡记录表
  await db.execute(`
    CREATE TABLE IF NOT EXISTS gacha_records (
      record_uid TEXT PRIMARY KEY,
      uid TEXT NOT NULL,
      pool_id TEXT NOT NULL,
      pool_name TEXT NOT NULL,
      char_id TEXT NOT NULL,
      char_name TEXT NOT NULL,
      rarity INTEGER NOT NULL,
      is_new INTEGER NOT NULL,
      is_free INTEGER NOT NULL,
      gacha_ts TEXT NOT NULL,
      seq_id TEXT NOT NULL,
      fetched_at INTEGER NOT NULL,
      category TEXT NOT NULL DEFAULT 'character',
      FOREIGN KEY (uid) REFERENCES accounts(uid)
    )
  `);

  // 武器抽卡记录表
  await db.execute(`
    CREATE TABLE IF NOT EXISTS weapon_records (
      record_uid TEXT PRIMARY KEY,
      uid TEXT NOT NULL,
      pool_id TEXT NOT NULL,
      pool_name TEXT NOT NULL,
      weapon_id TEXT NOT NULL,
      weapon_name TEXT NOT NULL,
      weapon_type TEXT NOT NULL,
      rarity INTEGER NOT NULL,
      is_new INTEGER NOT NULL,
      gacha_ts TEXT NOT NULL,
      seq_id TEXT NOT NULL,
      fetched_at INTEGER NOT NULL,
      category TEXT NOT NULL DEFAULT 'weapon',
      FOREIGN KEY (uid) REFERENCES accounts(uid)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS rerun_counts (
      uid TEXT NOT NULL REFERENCES accounts(uid), category TEXT NOT NULL,
      pool_id TEXT NOT NULL, pool_name TEXT NOT NULL, total_pull_count INTEGER NOT NULL,
      fetched_at INTEGER NOT NULL, PRIMARY KEY (uid, category, pool_id)
    )
  `);

  // NULL is a legacy row. New local writes and their pending marker are atomic.
  for (const table of ['gacha_records', 'weapon_records']) {
    const columns = await db.select<Array<{ name: string }>>(`PRAGMA table_info(${table})`);
    if (!columns.some(column => column.name === 'upload_state')) {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN upload_state TEXT`);
    }
  }

  // 创建索引
  // 独立建索引也会升级已存在的表；CREATE TABLE IF NOT EXISTS 不会补齐表内约束。
  // 若旧数据存在冲突则让初始化失败并保留数据，不静默删除记录。
  await db.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_gacha_uid_seq ON gacha_records(uid, seq_id)
  `);
  await db.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_weapon_uid_seq ON weapon_records(uid, seq_id)
  `);
  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_gacha_uid ON gacha_records(uid)
  `);
  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_gacha_ts ON gacha_records(gacha_ts)
  `);
  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_weapon_uid ON weapon_records(uid)
  `);
  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_weapon_ts ON weapon_records(gacha_ts)
  `);
}

/**
 * 关闭数据库连接
 */
export async function closeDB(): Promise<void> {
  if (db) {
    await db.close();
    db = null;
  }
}

// ============== 账号操作 ==============

export type DBAccount = {
  uid: string;
  hg_uid: string | null;
  provider: string | null;
  channel_name: string;
  roles: string; // JSON string
  added_at: number;
  removed?: number;
};

/**
 * 获取所有账号
 */
export async function dbGetAccounts(includeRemoved = false): Promise<DBAccount[]> {
  const database = await getDB();
  return await database.select<DBAccount[]>(
    `SELECT uid, hg_uid, provider, channel_name, roles, added_at, removed FROM accounts ${includeRemoved ? '' : 'WHERE removed = 0'} ORDER BY added_at DESC`,
  );
}

/**
 * 保存账号（插入或更新）
 */
export async function dbSaveAccount(account: DBAccount, mode: 'bind' | 'restore' = 'bind'): Promise<void> {
  const database = await getDB();
  await database.execute(
    `INSERT INTO accounts (uid, hg_uid, provider, channel_name, roles, added_at, removed)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT(uid) ${mode === 'restore' ? 'DO NOTHING' : `DO UPDATE SET hg_uid = excluded.hg_uid, provider = excluded.provider,
       channel_name = excluded.channel_name, roles = excluded.roles, added_at = excluded.added_at, removed = 0`}`,
    [
      account.uid,
      account.hg_uid,
      account.provider,
      account.channel_name,
      account.roles,
      account.added_at,
      mode === 'restore' && account.removed ? 1 : 0,
    ],
  );
}

/**
 * 移除账号绑定，保留账号行与抽卡历史；重新绑定时恢复显示。
 */
export async function dbRemoveAccount(uid: string): Promise<void> {
  const database = await getDB();
  await database.execute('UPDATE accounts SET removed = 1 WHERE uid = $1', [uid]);
}

// ============== 角色抽卡记录操作 ==============

export type DBGachaRecord = {
  record_uid: string;
  uid: string;
  pool_id: string;
  pool_name: string;
  char_id: string;
  char_name: string;
  rarity: number;
  is_new: number; // SQLite boolean
  is_free: number;
  gacha_ts: string;
  seq_id: string;
  fetched_at: number;
  category: string;
  upload_state?: string | null;
};

/**
 * 获取角色抽卡记录
 * 按 gacha_ts 和 seq_id 排序，确保同一十连内的记录顺序正确
 */
export async function dbGetGachaRecords(uid?: string): Promise<DBGachaRecord[]> {
  const database = await getDB();
  if (uid) {
    return await database.select<DBGachaRecord[]>(
      'SELECT * FROM gacha_records WHERE uid = $1 ORDER BY gacha_ts DESC, seq_id DESC',
      [uid],
    );
  }
  return await database.select<DBGachaRecord[]>(
    'SELECT * FROM gacha_records ORDER BY gacha_ts DESC, seq_id DESC',
  );
}

/**
 * 批量保存角色抽卡记录
 * @returns 实际新增或修正的记录数量；写入失败向调用者抛出异常。
 */
export function dbSaveGachaRecords(records: DBGachaRecord[], cloudUser?: string): Promise<number> {
  return saveRecords(records, cloudUser);
}

/**
 * 清除指定 UID 的角色抽卡记录
 */
export async function dbClearGachaRecords(uid: string): Promise<void> {
  const database = await getDB();
  await database.execute('DELETE FROM gacha_records WHERE uid = $1', [uid]);
}

// ============== 武器抽卡记录操作 ==============

export type DBWeaponRecord = {
  record_uid: string;
  uid: string;
  pool_id: string;
  pool_name: string;
  weapon_id: string;
  weapon_name: string;
  weapon_type: string;
  rarity: number;
  is_new: number;
  gacha_ts: string;
  seq_id: string;
  fetched_at: number;
  category: string;
  upload_state?: string | null;
};

/**
 * 获取武器抽卡记录
 * 按 gacha_ts 和 seq_id 排序，确保同一十连内的记录顺序正确
 */
export async function dbGetWeaponRecords(uid?: string): Promise<DBWeaponRecord[]> {
  const database = await getDB();
  if (uid) {
    return await database.select<DBWeaponRecord[]>(
      'SELECT * FROM weapon_records WHERE uid = $1 ORDER BY gacha_ts DESC, seq_id DESC',
      [uid],
    );
  }
  return await database.select<DBWeaponRecord[]>(
    'SELECT * FROM weapon_records ORDER BY gacha_ts DESC, seq_id DESC',
  );
}

/**
 * 批量保存武器抽卡记录
 * @returns 实际新增或修正的记录数量；写入失败向调用者抛出异常。
 */
export function dbSaveWeaponRecords(records: DBWeaponRecord[], cloudUser?: string): Promise<number> {
  return saveRecords(records, cloudUser);
}

/**
 * 清除指定 UID 的武器抽卡记录
 */
export async function dbClearWeaponRecords(uid: string): Promise<void> {
  const database = await getDB();
  await database.execute('DELETE FROM weapon_records WHERE uid = $1', [uid]);
}

async function saveRecords(
  records: ReadonlyArray<DBGachaRecord | DBWeaponRecord>,
  cloudUser?: string,
): Promise<number> {
  if (!records.length) return 0;
  const database = await getDB();
  let changed = 0;
  for (const record of records) {
    const character = 'char_id' in record;
    const table = character ? 'gacha_records' : 'weapon_records';
    const fields = [
      'record_uid',
      'uid',
      'pool_id',
      'pool_name',
      ...(character
        ? ['char_id', 'char_name', 'is_free']
        : ['weapon_id', 'weapon_name', 'weapon_type']),
      'rarity',
      'is_new',
      'gacha_ts',
      'seq_id',
      'fetched_at',
      'category',
    ];
    const values = fields.map((field) => record[field as keyof typeof record]);
    // fetched_at is capture metadata, not a reason to rewrite an identical pull.
    const mutable = fields.filter(
      (field) => !['record_uid', 'uid', 'seq_id', 'fetched_at'].includes(field),
    );
    const assignments = [...mutable, 'fetched_at']
      .map((field) => field + '=excluded.' + field)
      .join(',');
    const differences = mutable
      .map((field) => table + '.' + field + ' IS NOT excluded.' + field)
      .join(' OR ');
    const cloudState = cloudUser === undefined ? null : `cloud:${cloudUser}`;
    const stateExpression = cloudState === null ? "'local:' || hex(randomblob(16))" : `$${values.length + 1}`;
    // Do not overwrite a newer pending local edit with a download in flight.
    const canMerge = cloudState === null ? '' : ` AND (${table}.upload_state IS NULL OR ${table}.upload_state = excluded.upload_state)`;
    const params = fields.map((_, i) => '$' + (i + 1)).join(',');
    const result = await database.execute(
      `INSERT INTO ${table} (${fields.join(',')},upload_state) VALUES (${params},${stateExpression})
       ON CONFLICT(uid,seq_id) DO UPDATE SET ${assignments},upload_state=excluded.upload_state
       WHERE (${differences})${canMerge}`,
      cloudState === null ? values : [...values, cloudState],
    );
    changed += result.rowsAffected;
  }
  return changed;
}

/** Confirm only the exact row version observed by this upload. */
export async function dbAcknowledgeUploads(
  uid: string, cloudUser: string, category: 'character' | 'weapon',
  rows: ReadonlyArray<{ seq_id: string; upload_state?: string | null }>,
): Promise<void> {
  if (!rows.length) return;
  const table = category === 'character' ? 'gacha_records' : 'weapon_records';
  const db = await getDB();
  const versions = rows.map(row => [row.seq_id, row.upload_state ?? '']);
  await db.execute(`UPDATE ${table} SET upload_state = $1 WHERE uid = $2
    AND (seq_id, COALESCE(upload_state, '')) IN (
      SELECT value ->> 0, value ->> 1 FROM json_each($3)
    )`, [`cloud:${cloudUser}`, uid, JSON.stringify(versions)]);
}

export async function dbResetUploadAcknowledgements(cloudUser: string) {
  const db = await getDB();
  for (const table of ['gacha_records', 'weapon_records']) {
    await db.execute(`UPDATE ${table} SET upload_state = NULL WHERE upload_state = $1`, [`cloud:${cloudUser}`]);
  }
}
