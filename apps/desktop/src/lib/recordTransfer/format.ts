import type { GachaRecord, StoredAccount, WeaponRecord } from '../storage/types';
import type { RecordMetadata } from '../storage/recordMetadata';
import { getAccountRoleId, getAccountServerId, makeAccountKey } from '../storage/accounts';
import { getTimestamp } from '../dateUtils';

export class TransferError extends Error {
  readonly code: 'invalidFormat' | 'invalidRecord' | 'targetRequired' | 'accountMismatch' | 'missingItem' | 'conflict' | 'writeFailed';
  readonly detail: string;

  constructor(code: TransferError['code'], detail = '') {
    super(`${code}${detail ? `: ${detail}` : ''}`);
    this.code = code;
    this.detail = detail;
  }
}

export type ImportPlan = {
  account: StoredAccount;
  characters: GachaRecord[];
  weapons: WeaponRecord[];
  skippedRewards: number;
  duplicates: number;
};

export function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TransferError('invalidFormat', label);
  return value as Record<string, unknown>;
}

export function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new TransferError('invalidRecord', label);
  return value.trim();
}

export function digits(value: unknown, label: string): string {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return value.trim();
  throw new TransferError('invalidRecord', label);
}

function bool(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new TransferError('invalidRecord', label);
  return value;
}

export function timestamp(value: unknown, label: string): string {
  const result = digits(value, label);
  if (!Number.isSafeInteger(Number(result)) || !Number.isFinite(new Date(getTimestamp(result)).getTime()) || getTimestamp(result) <= 0) {
    throw new TransferError('invalidRecord', label);
  }
  return result;
}

function bundleAccount(value: unknown, now: number): StoredAccount {
  const raw = object(value, 'account');
  const role = object(raw.roleId, 'account.roleId');
  const provider = raw.provider ?? 'hypergryph';
  if (provider !== 'hypergryph' && provider !== 'gryphline') throw new TransferError('invalidFormat', 'account.provider');
  const roleId = digits(role.roleId, 'account.roleId.roleId');
  const serverId = digits(role.serverId, 'account.roleId.serverId');
  const hgUid = digits(raw.uid, 'account.uid');
  return {
    uid: makeAccountKey(serverId, roleId, provider), provider, roleId, serverId, hgUid,
    channelName: provider === 'hypergryph' ? 'Hypergryph' : 'Gryphline', addedAt: now,
    roles: [{ roleId, serverId, nickName: typeof role.nickName === 'string' ? role.nickName : roleId,
      serverName: typeof role.serverName === 'string' ? role.serverName : serverId,
      level: 0, isDefault: true, isBanned: false, registerTs: 0 }],
  };
}

function readMetadata(raw: Record<string, unknown>, groupKey: string, label: string): RecordMetadata {
  const result: RecordMetadata = { groupKey };
  for (const field of ['kind', 'poolType', 'nameText'] as const) {
    if (raw[field] !== undefined) {
      if (typeof raw[field] !== 'string') throw new TransferError('invalidRecord', `${label}.${field}`);
      result[field] = raw[field];
    }
  }
  if (raw.poolVersion !== undefined) {
    if (raw.poolVersion !== null && (typeof raw.poolVersion !== 'number' || !Number.isSafeInteger(raw.poolVersion) || raw.poolVersion < 0)) {
      throw new TransferError('invalidRecord', `${label}.poolVersion`);
    }
    result.poolVersion = raw.poolVersion;
  }
  return result;
}

/** Parse the reference app's gacha/<account>.json and WebDAV account bundle. */
export function parseEndfieldGacha(value: unknown, target?: StoredAccount, now = Date.now()): ImportPlan {
  const raw = object(value, 'JSON');
  if (!Object.hasOwn(raw, 'character') && !Object.hasOwn(raw, 'weapon')) throw new TransferError('invalidFormat', 'character / weapon');
  if (raw.schema_version !== undefined && raw.schema_version !== 1) throw new TransferError('invalidFormat', 'schema_version');
  const account = raw.account !== undefined ? bundleAccount(raw.account, now) : target;
  if (!account) throw new TransferError('targetRequired');
  const result: ImportPlan = { account, characters: [], weapons: [], skippedRewards: 0, duplicates: 0 };
  for (const category of ['character', 'weapon'] as const) {
    const groups = object(raw[category] === undefined ? {} : raw[category], category);
    for (const [groupKey, entries] of Object.entries(groups)) {
      if (!Array.isArray(entries) || !groupKey.trim()) throw new TransferError('invalidFormat', `${category}.${groupKey}`);
      for (const [index, value] of entries.entries()) {
        const label = `${category}.${groupKey}[${index + 1}]`;
        const record = object(value, label);
        // These are rewards, not pulls; including them would corrupt pity and draw counts.
        if (typeof record.kind === 'string' && record.kind.startsWith('gift')) { result.skippedRewards++; continue; }
        if (typeof record.rarity !== 'number' || !Number.isInteger(record.rarity) || record.rarity < 3 || record.rarity > 6) {
          throw new TransferError('invalidRecord', `${label}.rarity`);
        }
        const seqId = digits(record.seqId, `${label}.seqId`);
        const common = {
          uid: account.uid, seqId, fetchedAt: now, poolId: text(record.poolId, `${label}.poolId`),
          poolName: text(record.poolName, `${label}.poolName`), rarity: record.rarity,
          gachaTs: timestamp(record.gachaTs, `${label}.gachaTs`), isNew: bool(record.isNew, `${label}.isNew`),
          metadata: readMetadata(record, groupKey, label),
        };
        if (category === 'character') {
          result.characters.push({ ...common, category, recordUid: `${account.uid}_char_${seqId}`,
            charId: text(record.charId, `${label}.charId`), charName: text(record.charName, `${label}.charName`),
            isFree: bool(record.isFree, `${label}.isFree`) });
        } else {
          if (record.weaponType !== undefined && typeof record.weaponType !== 'string') throw new TransferError('invalidRecord', `${label}.weaponType`);
          result.weapons.push({ ...common, category, recordUid: `${account.uid}_weapon_${seqId}`,
            weaponId: text(record.weaponId, `${label}.weaponId`), weaponName: text(record.weaponName, `${label}.weaponName`),
            weaponType: typeof record.weaponType === 'string' ? record.weaponType : '' });
        }
      }
    }
  }
  // Detect conflicts across groups before any database writes.
  const count = result.characters.length + result.weapons.length;
  result.characters = uniqueRecords(result.characters);
  result.weapons = uniqueRecords(result.weapons);
  result.duplicates = count - result.characters.length - result.weapons.length;
  return result;
}

export function uniqueRecords<T extends GachaRecord | WeaponRecord>(incoming: T[], existing: T[] = []): T[] {
  const records = new Map(existing.map(record => [record.seqId, { ...record }]));
  const added: T[] = [];
  for (const record of incoming) {
    const prior = records.get(record.seqId);
    if (prior) {
      const itemId = (item: GachaRecord | WeaponRecord) => item.category === 'character' ? item.charId : item.weaponId;
      if (prior.uid !== record.uid || prior.category !== record.category || prior.poolId !== record.poolId || itemId(prior) !== itemId(record) ||
        prior.rarity !== record.rarity || prior.isNew !== record.isNew || Math.floor(getTimestamp(prior.gachaTs) / 1000) !== Math.floor(getTimestamp(record.gachaTs) / 1000) ||
        (prior.category === 'character' && record.category === 'character' && prior.isFree !== record.isFree)) {
        throw new TransferError('conflict', `${record.category} seqId=${record.seqId}`);
      }
      const metadata = mergeMetadata(prior, record);
      if (metadata) prior.metadata = metadata;
      continue;
    }
    const copy = { ...record };
    records.set(record.seqId, copy);
    added.push(copy);
  }
  return added;
}

export function mergeMetadata(existing: GachaRecord | WeaponRecord, incoming: GachaRecord | WeaponRecord): RecordMetadata | undefined {
  const previousVersion = existing.metadata?.poolVersion;
  const nextVersion = incoming.metadata?.poolVersion;
  if (previousVersion != null && nextVersion != null && previousVersion !== nextVersion) {
    throw new TransferError('conflict', `${incoming.category} seqId=${incoming.seqId} poolVersion`);
  }
  if (!incoming.metadata) return existing.metadata;
  const merged = { ...existing.metadata, ...incoming.metadata };
  for (const key of ['groupKey', 'kind', 'poolType', 'poolVersion', 'nameText'] as const) {
    if (existing.metadata?.[key] != null) Object.assign(merged, { [key]: existing.metadata[key] });
  }
  return merged;
}

export function compareSequence(a: string, b: string): number {
  const first = BigInt(digits(a, 'seqId')); const second = BigInt(digits(b, 'seqId'));
  return first < second ? -1 : first > second ? 1 : 0;
}

export function characterGroup(poolId: string): string {
  const prefix = poolId.split('_')[0]?.toLowerCase();
  const types: Record<string, string> = { special: 'Special', rerun: 'Rerun', joint: 'Joint', extra: 'Joint', standard: 'Standard', beginner: 'Beginner' };
  const type = prefix ? types[prefix] : undefined;
  if (!type) throw new TransferError('invalidRecord', `poolId=${poolId}`);
  return `E_CharacterGachaPoolType_${type}`;
}

type ExportedRecord = Record<string, string | number | boolean | null>;
export type EndfieldGachaFile = {
  character_max_seqid: string;
  weapon_max_seqid: string;
  character: Record<string, ExportedRecord[]>;
  weapon: Record<string, ExportedRecord[]>;
  schema_version?: 1;
  account?: { key: string; provider: string; uid: string; roleId: { roleId: string; serverId: string; serverName: string; nickName: string } };
  updatedAt?: string;
};

export function createEndfieldGacha(account: StoredAccount, characters: GachaRecord[], weapons: WeaponRecord[], now = Date.now()): EndfieldGachaFile {
  const group = (records: Array<GachaRecord | WeaponRecord>) => {
    const groups = new Map<string, ExportedRecord[]>();
    for (const record of [...records].sort((a, b) => -compareSequence(a.seqId, b.seqId))) {
      if (record.uid !== account.uid) throw new TransferError('accountMismatch');
      const { metadata } = record;
      const key = metadata?.groupKey ?? (record.category === 'character' ? characterGroup(record.poolId) : record.poolId);
      const item: ExportedRecord = { poolId: record.poolId, poolName: record.poolName, rarity: record.rarity,
        isNew: record.isNew, gachaTs: timestamp(record.gachaTs, 'gachaTs'), seqId: digits(record.seqId, 'seqId') };
      if (record.category === 'character') Object.assign(item, { charId: record.charId, charName: record.charName, isFree: record.isFree });
      else Object.assign(item, { weaponId: record.weaponId, weaponName: record.weaponName, weaponType: record.weaponType });
      for (const field of ['kind', 'poolType', 'poolVersion', 'nameText'] as const) {
        if (metadata?.[field] !== undefined) item[field] = metadata[field];
      }
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    return Object.fromEntries(groups);
  };
  const max = (records: Array<GachaRecord | WeaponRecord>) => records.reduce((value, record) => !value || compareSequence(record.seqId, value) > 0 ? record.seqId : value, '');
  const result: EndfieldGachaFile = {
    character_max_seqid: max(characters), weapon_max_seqid: max(weapons), character: group(characters), weapon: group(weapons),
  };
  const roleId = getAccountRoleId(account); const serverId = getAccountServerId(account);
  // The reference app's UID is the login UID, not the visible role ID. Never invent it.
  if (account.hgUid && roleId && serverId) {
    const role = account.roles.find(item => item.roleId === roleId && item.serverId === serverId);
    result.schema_version = 1;
    result.account = { key: `${account.hgUid}_${roleId}`, provider: account.provider ?? 'hypergryph', uid: account.hgUid,
      roleId: { roleId, serverId, serverName: role?.serverName ?? serverId, nickName: role?.nickName ?? roleId } };
    result.updatedAt = new Date(now).toISOString();
  }
  return result;
}
