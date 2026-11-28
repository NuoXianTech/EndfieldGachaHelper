import { getAccounts, saveAccount, getAccountRoleId, getAccountServerId } from '../storage/accounts';
import { getGachaRecords, saveGachaRecords } from '../storage/gachaRecords';
import { getWeaponRecords, saveWeaponRecords } from '../storage/weaponRecords';
import { getPoolContext, loadPoolConfig } from '../poolCatalog';
import type { StoredAccount } from '../storage/types';
import { createEndfieldGacha, mergeMetadata, parseEndfieldGacha, TransferError, uniqueRecords, type ImportPlan } from './format';
import { readEndfieldExcel, writeEndfieldExcel } from './excel';
import { getDB } from '../db';
import { notifyStorageChange } from '../storage/events';

export type TransferResult = { accounts: number; charRecords: number; weaponRecords: number; duplicates: number; skippedRewards: number };

export async function applyImport(plan: ImportPlan): Promise<TransferResult> {
  const accounts = await getAccounts();
  const roleId = getAccountRoleId(plan.account);
  const serverId = getAccountServerId(plan.account);
  const account = accounts.find(item => item.uid === plan.account.uid || (
    roleId && serverId &&
    (item.provider ?? 'hypergryph') === (plan.account.provider ?? 'hypergryph') &&
    getAccountRoleId(item) === roleId && getAccountServerId(item) === serverId
  ));
  const target = account ?? plan.account;
  if (account && ((account.provider ?? 'hypergryph') !== (plan.account.provider ?? 'hypergryph') ||
    (account.hgUid && plan.account.hgUid && account.hgUid !== plan.account.hgUid))) {
    throw new TransferError('accountMismatch');
  }
  const [oldCharacters, oldWeapons] = await Promise.all([getGachaRecords(target.uid), getWeaponRecords(target.uid)]);
  const incomingCharacters = plan.characters.map(record => ({ ...record, uid: target.uid, recordUid: `${target.uid}_char_${record.seqId}` }));
  const incomingWeapons = plan.weapons.map(record => ({ ...record, uid: target.uid, recordUid: `${target.uid}_weapon_${record.seqId}` }));
  const characters = uniqueRecords(incomingCharacters, oldCharacters);
  const weapons = uniqueRecords(incomingWeapons, oldWeapons);
  const updates = [
    ...metadataUpdates(incomingCharacters, oldCharacters),
    ...metadataUpdates(incomingWeapons, oldWeapons),
  ];
  if (!account) await saveAccount(target);
  else if (!account.hgUid && plan.account.hgUid) await saveAccount({ ...account, hgUid: plan.account.hgUid });
  // Strict writes report persistence errors instead of claiming that lost rows were imported.
  const charRecords = await saveGachaRecords(characters, true);
  const weaponRecords = await saveWeaponRecords(weapons, true);
  if (charRecords !== characters.length || weaponRecords !== weapons.length) throw new TransferError('writeFailed');
  if (updates.length) {
    const database = await getDB();
    for (const { record, metadata } of updates) {
      const table = record.category === 'character' ? 'gacha_records' : 'weapon_records';
      const result = await database.execute(
        `UPDATE ${table} SET transfer_metadata = $1 WHERE record_uid = $2 AND uid = $3 AND seq_id = $4`,
        [metadata, record.recordUid, record.uid, record.seqId],
      );
      if (result.rowsAffected !== 1) throw new TransferError('writeFailed');
    }
    notifyStorageChange({ reason: 'importMetadata', keys: ['gachaRecords', 'weaponRecords'] });
  }
  return { accounts: account ? 0 : 1, charRecords, weaponRecords,
    duplicates: plan.duplicates + incomingCharacters.length + incomingWeapons.length - characters.length - weapons.length,
    skippedRewards: plan.skippedRewards };
}

function metadataUpdates<T extends ImportPlan['characters'][number] | ImportPlan['weapons'][number]>(incoming: T[], existing: T[]) {
  const previous = new Map(existing.map(record => [record.seqId, record]));
  return incoming.flatMap(record => {
    const old = previous.get(record.seqId);
    if (!old) return [];
    const metadata = JSON.stringify(mergeMetadata(old, record));
    return metadata && metadata !== JSON.stringify(old.metadata) ? [{ record: old, metadata }] : [];
  });
}

export async function importEndfieldJSON(value: unknown, target?: StoredAccount): Promise<TransferResult> {
  return applyImport(parseEndfieldGacha(value, target));
}

export async function importEndfieldXLSX(input: ArrayBuffer, target: StoredAccount): Promise<TransferResult> {
  const context = getPoolContext(target);
  const plan = await readEndfieldExcel(input, target, id => loadPoolConfig(id, context));
  return applyImport(plan);
}

export async function exportEndfield(account: StoredAccount, format: 'json' | 'xlsx') {
  const [characters, weapons] = await Promise.all([getGachaRecords(account.uid), getWeaponRecords(account.uid)]);
  if (format === 'xlsx') return { contents: await writeEndfieldExcel(characters, weapons), filename: `Endfield_Gacha_${getAccountRoleId(account) ?? 'account'}.xlsx` };
  const data = createEndfieldGacha(account, characters, weapons);
  const key = data.account?.key ?? getAccountRoleId(account) ?? 'account';
  const filename = Array.from(`${key}.json`, char => char.charCodeAt(0) < 32 || /[<>:"/\\|?*]/.test(char) ? '_' : char).join('');
  return { contents: JSON.stringify(data, null, 2) + '\n', filename };
}
