// @vitest-environment node
import { expect, it } from 'vitest';
import { parsePoolContent } from '@efgachahelper/pool-data';
import { calculatePoolSegments, calculateFeaturedPullAverage } from './utils';
import type { UnifiedGachaRecord } from '../../../lib/storage';

it('marks every featured ID as UP and leaves unavailable metadata unknown', () => {
  const records = ['first', 'second', 'off'].map((charId, index): UnifiedGachaRecord => ({
    uid: 'account', recordUid: String(index), fetchedAt: 0, category: 'character', poolId: 'joint_new', poolName: 'New',
    rarity: 6, isNew: false, gachaTs: String(1000 + index), seqId: String(index), charId, itemName: 'translated',
  }));
  const config = parsePoolContent({ code: 0, data: { pool: {
    pool_gacha_type: 'char', pool_type: 'extra', pool_name: 'New', up6_name: '', up6_image: '',
    rotate_reward_item_list: ['First的信物', 'Second的信物'],
    all: [{ id: 'first', name: 'First', rarity: 6 }, { id: 'second', name: 'Second', rarity: 6 }],
  } } });
  const segments = calculatePoolSegments(records, config);
  expect(segments.filter(segment => segment.isUp)).toHaveLength(2);
  expect(segments.filter(segment => segment.isUp === false)).toHaveLength(1);
  expect(calculatePoolSegments(records, null).every(segment => segment.isUp === undefined)).toBe(true);
  expect(calculateFeaturedPullAverage(records, new Map([['joint_new', config]]))).toBe(1);
  const missing = { ...records[0]!, poolId: 'unknown', recordUid: 'missing' };
  expect(calculateFeaturedPullAverage([missing, ...records], new Map([['joint_new', config]]))).toBeNull();
});
