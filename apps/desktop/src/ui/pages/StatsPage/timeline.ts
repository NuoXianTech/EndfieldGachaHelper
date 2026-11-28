import type { UnifiedGachaRecord } from '../../../lib/storage';
import { getPoolTypePrefix } from '../../../lib/storage';
import { sortRecordsByTimeAndSeq } from '../../../lib/poolUtils';

export type TimelineEntry = { record: UnifiedGachaRecord; pulls: number | null };

/** Free results are shown without changing pity; featured character banners share a counter. */
export function buildSixStarTimeline(records: UnifiedGachaRecord[]): TimelineEntry[] {
  const counters = new Map<string, number>();
  const timeline: TimelineEntry[] = [];
  for (const record of sortRecordsByTimeAndSeq(records)) {
    if (record.isFree) {
      if (record.rarity === 6) timeline.push({ record, pulls: null });
      continue;
    }
    const family =
      record.category === 'character' && getPoolTypePrefix(record.poolId) === 'special'
        ? 'special-shared'
        : record.poolId;
    const key = JSON.stringify([record.uid, record.category, family]);
    const pulls = (counters.get(key) ?? 0) + 1;
    counters.set(key, pulls);
    if (record.rarity === 6) {
      timeline.push({ record, pulls });
      counters.set(key, 0);
    }
  }
  return timeline;
}
