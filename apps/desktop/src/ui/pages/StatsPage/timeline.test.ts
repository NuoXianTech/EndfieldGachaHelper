import { expect, it } from 'vitest';
import type { UnifiedGachaRecord } from '../../../lib/storage';
import { buildSixStarTimeline } from './timeline';

function record(seq: number, changes: Partial<UnifiedGachaRecord> = {}): UnifiedGachaRecord {
  return {
    uid: 'A',
    recordUid: String(seq),
    fetchedAt: 0,
    category: 'character',
    poolId: 'special_1',
    poolName: 'Featured',
    itemName: 'Operator',
    rarity: 4,
    isNew: false,
    isFree: false,
    gachaTs: '1000',
    seqId: String(seq),
    ...changes,
  };
}

it('carries featured pity across banners, without counting or resetting on free six-stars', () => {
  const records = [
    record(1),
    record(2),
    record(3, { rarity: 6, isFree: true }),
    record(4, { poolId: 'special_2' }),
    record(5, { poolId: 'special_2', rarity: 6 }),
  ];
  expect(buildSixStarTimeline([...records].reverse()).map((entry) => entry.pulls)).toEqual([
    null,
    4,
  ]);
  expect(records.map((item) => item.seqId)).toEqual(['1', '2', '3', '4', '5']);
});

it('isolates accounts, categories and non-shared banners', () => {
  const records = [
    record(1),
    record(2, { uid: 'B', rarity: 6 }),
    record(3, { poolId: 'standard', rarity: 6 }),
    record(4, { category: 'weapon', rarity: 6 }),
    record(5, { rarity: 6 }),
  ];
  expect(buildSixStarTimeline(records).map((entry) => entry.pulls)).toEqual([1, 1, 1, 2]);
});

it('resets after each paid six-star and excludes the unfinished interval', () => {
  const records = [record(1, { rarity: 6 }), record(2), record(3, { rarity: 6 }), record(4)];
  expect(buildSixStarTimeline(records).map((entry) => entry.pulls)).toEqual([1, 2]);
  expect(buildSixStarTimeline([])).toEqual([]);
});
