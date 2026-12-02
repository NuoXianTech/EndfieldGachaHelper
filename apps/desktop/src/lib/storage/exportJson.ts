/**
 * JSON 导出/导入
 */

import type { ExportData, ExportDataV1, ExportDataV2 } from './types';
import { getAccounts, saveAccounts } from './accounts';
import { getGachaRecords, saveGachaRecords } from './gachaRecords';
import { getWeaponRecords, saveWeaponRecords } from './weaponRecords';
import { readRerunCounts, saveRerunCounts } from '../rerunCounts';
import { notifyStorageChange } from './events';

/**
 * 导出数据为 JSON 格式
 */
export async function exportData(): Promise<ExportData> {
  const [accounts, records, weaponRecords] = await Promise.all([
    // 保留已移除账号的归属信息，确保它们的历史记录仍能完整备份和恢复。
    getAccounts(true),
    getGachaRecords(),
    getWeaponRecords(),
  ]);

  return {
    schemaVersion: 3,
    rerunCounts: (
      await Promise.all(
        accounts.map(async (account) =>
          (await readRerunCounts(account.uid)).map((row) => ({ ...row, uid: account.uid })),
        ),
      )
    ).flat(),
    exportedAt: Date.now(),
    accounts,
    records,
    weaponRecords,
  };
}

/**
 * 从 JSON 导入数据
 * @returns 导入结果统计
 */
export async function importData(data: ExportData | ExportDataV2 | ExportDataV1): Promise<{
  accounts: number;
  charRecords: number;
  weaponRecords: number;
}> {
  if (![1, 2, 3].includes(data.schemaVersion)) throw new Error('不支持的备份版本');
  if (data.schemaVersion === 3) {
    const uids = new Set(data.accounts.map((account) => account.uid));
    if (
      !Array.isArray(data.rerunCounts) ||
      !data.rerunCounts.every(
        (row) =>
          row &&
          uids.has(row.uid) &&
          (row.category === 'weapon' || row.category === 'character') &&
          typeof row.poolId === 'string' &&
          row.poolId &&
          typeof row.poolName === 'string' &&
          Number.isSafeInteger(row.totalPullCount) &&
          row.totalPullCount >= 0 &&
          Number.isSafeInteger(row.fetchedAt) &&
          row.fetchedAt >= 0,
      )
    )
      throw new Error('备份中的重构累计记录无效');
  }
  // Existing local bindings and visibility win. Only restore missing accounts.
  await saveAccounts(data.accounts, 'restore');
  const existingChars = new Set((await getGachaRecords()).map((record) => record.recordUid));
  const newCharRecords = await saveGachaRecords(
    data.records.filter((record) => !existingChars.has(record.recordUid)),
  );
  let newWeaponRecords = 0;
  if ('weaponRecords' in data) {
    const existingWeapons = new Set((await getWeaponRecords()).map((record) => record.recordUid));
    newWeaponRecords = await saveWeaponRecords(
      data.weaponRecords.filter((record) => !existingWeapons.has(record.recordUid)),
    );
  }
  if (data.schemaVersion === 3) {
    for (const row of data.rerunCounts)
      await saveRerunCounts(row.uid, row.category, [row], row.fetchedAt);
  }
  notifyStorageChange({
    reason: 'importData',
    keys: ['accounts', 'gachaRecords', 'weaponRecords', 'rerunCounts'],
  });
  return {
    accounts: data.accounts.length,
    charRecords: newCharRecords,
    weaponRecords: newWeaponRecords,
  };
}
