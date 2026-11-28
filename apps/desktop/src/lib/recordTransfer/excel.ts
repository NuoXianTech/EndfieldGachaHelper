import type { Sheet } from 'read-excel-file/browser';
import type { PoolConfig } from '@efgachahelper/pool-data';
import type { GachaRecord, StoredAccount, WeaponRecord } from '../storage/types';
import { getTimestamp } from '../dateUtils';
import { characterGroup, compareSequence, digits, parseEndfieldGacha, text, TransferError, type ImportPlan } from './format';

export const EXCEL_HEADERS = ['时间', '名称', '星级', '卡池名', '卡池 ID', '是否 NEW', '是否为加急招募', 'seqId'] as const;
type ResolvePool = (id: string) => Promise<PoolConfig | null>;

function localTime(value: string): string {
  const date = new Date(getTimestamp(value));
  if (!Number.isFinite(date.getTime()) || getTimestamp(value) <= 0) throw new TransferError('invalidRecord', 'gachaTs');
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function parseLocalTime(value: unknown, label: string): string {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    // XLSX serial dates have no timezone; the reader represents their wall-clock fields in UTC.
    return String(new Date(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(), value.getUTCHours(), value.getUTCMinutes(), value.getUTCSeconds()).getTime());
  }
  if (typeof value !== 'string') throw new TransferError('invalidRecord', label);
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new TransferError('invalidRecord', label);
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number) as [number, number, number, number, number, number];
  const date = new Date(year, month - 1, day, hour, minute, second);
  if (localTime(String(date.getTime())) !== value) throw new TransferError('invalidRecord', label);
  return String(date.getTime());
}

function yesNo(value: unknown, label: string): boolean {
  if (value === '是') return true;
  if (value === '否') return false;
  throw new TransferError('invalidRecord', label);
}

/** Same two sheets and eight columns as endfield-gacha. Sequence IDs stay text. */
export function createExcelSheets(characters: GachaRecord[], weapons: WeaponRecord[]): Sheet[] {
  const rows = (records: Array<GachaRecord | WeaponRecord>) => [...records]
    .sort((a, b) => getTimestamp(b.gachaTs) - getTimestamp(a.gachaTs) || -compareSequence(a.seqId, b.seqId))
    .map(record => [localTime(record.gachaTs), record.category === 'character' ? record.charName : record.weaponName,
      record.rarity, record.poolName, record.poolId, record.isNew ? '是' : '否',
      record.category === 'character' && record.isFree ? '是' : '否', digits(record.seqId, 'seqId')]);
  return [
    { sheet: '角色记录', data: [[...EXCEL_HEADERS], ...rows(characters)] },
    { sheet: '武器记录', data: [[...EXCEL_HEADERS], ...rows(weapons)] },
  ];
}

export async function parseExcelSheets(sheets: Sheet<string | number>[], target: StoredAccount, resolvePool: ResolvePool, now = Date.now()): Promise<ImportPlan> {
  if (sheets.length !== 2 || sheets.filter(sheet => sheet.sheet === '角色记录').length !== 1 || sheets.filter(sheet => sheet.sheet === '武器记录').length !== 1) {
    throw new TransferError('invalidFormat', '角色记录 / 武器记录');
  }
  const character: Record<string, unknown[]> = Object.create(null) as Record<string, unknown[]>;
  const weapon: Record<string, unknown[]> = Object.create(null) as Record<string, unknown[]>;
  const pools = new Map<string, PoolConfig | null>();
  for (const sheet of sheets) {
    const headers = sheet.data[0];
    if (!headers || EXCEL_HEADERS.some(header => headers.filter(value => value === header).length !== 1)) throw new TransferError('invalidFormat', `${sheet.sheet}: headers`);
    const indexes = EXCEL_HEADERS.map(header => headers.indexOf(header));
    const isCharacter = sheet.sheet === '角色记录';
    for (let index = 1; index < sheet.data.length; index++) {
      const row = sheet.data[index]!;
      if (row.every(cell => cell === null || cell === '')) continue;
      const label = `${sheet.sheet}:${index + 1}`;
      const cells = indexes.map(column => row[column]);
      const poolId = text(cells[4], `${label}: 卡池 ID`);
      const name = text(cells[1], `${label}: 名称`);
      const rarity = Number(cells[2]);
      if (!Number.isInteger(rarity) || rarity < 3 || rarity > 6) throw new TransferError('invalidRecord', `${label}: 星级`);
      const seqId = digits(cells[7], `${label}: seqId`);
      if (!pools.has(poolId)) pools.set(poolId, await resolvePool(poolId));
      const config = pools.get(poolId);
      if (!config || config.pool.pool_gacha_type !== (isCharacter ? 'char' : 'weapon')) throw new TransferError('missingItem', `${label}: ${poolId} / ${name}`);
      const items = config.pool.all.filter(item => item.name === name && item.rarity === rarity);
      if (items.length !== 1) throw new TransferError('missingItem', `${label}: ${poolId} / ${name}`);
      const item = items[0]!;
      const isFree = yesNo(cells[6], `${label}: 是否为加急招募`);
      if (!isCharacter && isFree) throw new TransferError('invalidRecord', `${label}: 是否为加急招募`);
      const common = { poolId, poolName: text(cells[3], `${label}: 卡池名`), rarity, seqId,
        gachaTs: parseLocalTime(cells[0], `${label}: 时间`), isNew: yesNo(cells[5], `${label}: 是否 NEW`) };
      const groupKey = isCharacter ? characterGroup(poolId) : poolId;
      const groups = isCharacter ? character : weapon;
      groups[groupKey] ??= [];
      groups[groupKey].push(isCharacter ? { ...common, charId: item.id, charName: name, isFree } :
        { ...common, weaponId: item.id, weaponName: name, weaponType: item.type === undefined ? '' : String(item.type) });
    }
  }
  return parseEndfieldGacha({ character, weapon }, target, now);
}

export async function readEndfieldExcel(input: ArrayBuffer, target: StoredAccount, resolvePool: ResolvePool): Promise<ImportPlan> {
  const { default: readExcel } = await import('read-excel-file/browser');
  // Large numeric cells cannot be represented exactly by JS numbers. Keep them as text.
  const sheets = await readExcel(input, { parseNumber: value => /^\d+$/.test(value) && !Number.isSafeInteger(Number(value)) ? value : Number(value) });
  return parseExcelSheets(sheets, target, resolvePool);
}

export async function writeEndfieldExcel(characters: GachaRecord[], weapons: WeaponRecord[]): Promise<Uint8Array> {
  const { default: writeExcel } = await import('write-excel-file/browser');
  const sheets = createExcelSheets(characters, weapons).map(sheet => ({ sheet: sheet.sheet,
    columns: [20, 24, 8, 24, 20, 12, 16, 24].map(width => ({ width })),
    data: sheet.data.map((row, index) => row.map(value => index === 0 ? { value: String(value ?? ''), fontWeight: 'bold' as const, textColor: '#1f4e79' } : value)) }));
  const blob = await writeExcel(sheets).toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}
