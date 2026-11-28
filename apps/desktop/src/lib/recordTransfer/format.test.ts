import { expect, it, vi } from 'vitest';
import fixture from './fixtures/endfield-gacha.json';
import { compareSequence, createEndfieldGacha, parseEndfieldGacha, uniqueRecords } from './format';
import { createExcelSheets, parseExcelSheets, readEndfieldExcel, writeEndfieldExcel } from './excel';
import type { PoolConfig } from '@efgachahelper/pool-data';
import { getTimestamp } from '../dateUtils';

const pool = (category: 'char' | 'weapon'): PoolConfig => ({ pool: {
  pool_gacha_type: category, pool_name: '测试池', up6_name: category === 'char' ? '汤汤' : '测试武器',
  up6_image: '', up6_ids: [], all: [{ id: category === 'char' ? 'chr_0027_tangtang' : 'wpn_pistol_0010', name: category === 'char' ? '汤汤' : '测试武器', rarity: 6 }],
} });

it('reads the reference bundle and preserves long IDs, free pulls, grouping, and versions through JSON', () => {
  const plan = parseEndfieldGacha(fixture);
  expect(plan.account.uid).toBe('1:20002');
  expect(plan.account.hgUid).toBe('10001');
  expect(plan.characters).toHaveLength(2);
  expect(plan.weapons).toHaveLength(1);
  expect(plan.skippedRewards).toBe(1);
  expect(plan.characters[0]?.seqId).toBe('9007199254740993124');
  const output = createEndfieldGacha(plan.account, plan.characters, plan.weapons);
  expect(output.account).toEqual(fixture.account);
  expect(output.character.E_CharacterGachaPoolType_Rerun).toEqual(fixture.character.E_CharacterGachaPoolType_Rerun.slice(0, 2));
  expect(output.weapon).toEqual(fixture.weapon);
  expect(output.character_max_seqid).toBe('9007199254740993124');
  expect(output.weapon_max_seqid).toBe('9007199254740993123');
  expect(JSON.stringify(output)).not.toMatch(/token|password|character_rerun_info/);
});

it('requires a target for raw files and uses bundle identity instead of the currently selected account', () => {
  expect(() => parseEndfieldGacha({ character: {}, weapon: {} })).toThrow('targetRequired');
  const target = { ...parseEndfieldGacha(fixture).account, uid: 'gryphline@2:123', provider: 'gryphline' as const };
  expect(parseEndfieldGacha(fixture, target).account.uid).toBe('1:20002');
  expect(parseEndfieldGacha({ character: fixture.character, weapon: {} }, target).characters[0]?.uid).toBe(target.uid);
  const overseas = structuredClone(fixture);
  overseas.account.provider = 'gryphline';
  expect(parseEndfieldGacha(overseas).account.uid).toBe('gryphline@1:20002');
  const offline = { ...parseEndfieldGacha(fixture).account };
  delete offline.hgUid;
  expect(createEndfieldGacha(offline, [], []).account).toBeUndefined();
});

it('rejects malformed files and unsafe numeric sequence IDs before import', () => {
  for (const value of [null, [], {}, { character: null }, { character: { pool: 'invalid' } }, { schema_version: 99, character: {} }]) {
    expect(() => parseEndfieldGacha(value, parseEndfieldGacha(fixture).account)).toThrow();
  }
  const invalid = structuredClone(fixture);
  Object.assign(invalid.character.E_CharacterGachaPoolType_Rerun[1]!, { seqId: Number('9007199254740993123') });
  expect(() => parseEndfieldGacha(invalid)).toThrow('seqId');
  invalid.character.E_CharacterGachaPoolType_Rerun[1]!.seqId = '9';
  Object.assign(invalid.character.E_CharacterGachaPoolType_Rerun[1]!, { isFree: 'false' });
  expect(() => parseEndfieldGacha(invalid)).toThrow('isFree');
});

it('deduplicates by sequence, detects conflicts, and sorts long IDs without number conversion', () => {
  const plan = parseEndfieldGacha(fixture);
  expect(uniqueRecords(plan.characters, plan.characters.map(record => ({ ...record, recordUid: 'legacy-key' })))).toEqual([]);
  expect(() => uniqueRecords([{ ...plan.characters[0]!, charId: 'different' }], plan.characters)).toThrow('conflict');
  const duplicate = structuredClone(fixture);
  duplicate.character.E_CharacterGachaPoolType_Rerun.push(duplicate.character.E_CharacterGachaPoolType_Rerun[0]!);
  expect(parseEndfieldGacha(duplicate).duplicates).toBe(1);
  expect(compareSequence('9007199254740993124', '9007199254740993123')).toBe(1);
  const original = plan.characters[0]!;
  const withoutMetadata = { ...original };
  delete withoutMetadata.metadata;
  const merged = uniqueRecords([withoutMetadata, original]);
  expect(merged[0]?.metadata?.poolVersion).toBe(2);
  expect(Object.hasOwn(withoutMetadata, 'metadata')).toBe(false);
});

it('writes a real XLSX with the reference sheets and reads it back without changing sequence IDs or free pulls', async () => {
  const plan = parseEndfieldGacha(fixture);
  const bytes = await writeEndfieldExcel(plan.characters, plan.weapons);
  expect(Array.from(bytes.slice(0, 2))).toEqual([80, 75]);
  const resolver = vi.fn((id: string) => Promise.resolve(pool(id.includes('chr') ? 'char' : 'weapon')));
  const parsed = await readEndfieldExcel(bytes.slice().buffer, plan.account, resolver);
  expect(parsed.characters.map(record => [record.seqId, record.charId, record.isFree])).toEqual(plan.characters.map(record => [record.seqId, record.charId, record.isFree]));
  expect(parsed.weapons[0]?.seqId).toBe('9007199254740993123');
  expect(parsed.weapons[0]?.weaponId).toBe('wpn_pistol_0010');
  expect(parsed.characters.map(record => getTimestamp(record.gachaTs))).toEqual(plan.characters.map(record => getTimestamp(record.gachaTs)));
  expect(resolver).toHaveBeenCalledTimes(2);
});

it('treats actual Excel date cells as local wall-clock time rather than UTC timestamps', async () => {
  const plan = parseEndfieldGacha(fixture);
  const sheets = createExcelSheets(plan.characters, []);
  sheets[0]!.data[1]![0] = new Date(Date.UTC(2026, 10, 29, 12, 34, 56));
  const parsed = await parseExcelSheets(sheets, plan.account, () => Promise.resolve(pool('char')));
  expect(parsed.characters[0]?.gachaTs).toBe(String(new Date(2026, 10, 29, 12, 34, 56).getTime()));
});

it('does not guess XLSX items or accept corrupt rows, timestamps, and duplicate sheets', async () => {
  const plan = parseEndfieldGacha(fixture);
  const sheets = createExcelSheets(plan.characters, plan.weapons);
  await expect(parseExcelSheets(sheets, plan.account, () => Promise.resolve(null))).rejects.toThrow('missingItem');
  const ambiguous = pool('char'); ambiguous.pool.all.push({ ...ambiguous.pool.all[0]!, id: 'duplicate-name' });
  await expect(parseExcelSheets(sheets, plan.account, () => Promise.resolve(ambiguous))).rejects.toThrow('missingItem');
  sheets[0]!.data[1]![0] = '2026-02-30 00:00:00';
  await expect(parseExcelSheets(sheets, plan.account, () => Promise.resolve(pool('char')))).rejects.toThrow('时间');
  await expect(parseExcelSheets([sheets[0]!, sheets[0]!], plan.account, () => Promise.resolve(pool('char')))).rejects.toThrow('invalidFormat');
});
