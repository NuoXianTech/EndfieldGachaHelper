import type { GachaCategory } from '@efgachahelper/shared';
import type { RerunCount } from '../features/endfield/endfieldApi';
import { getDB } from './db';

export type StoredRerunCount = RerunCount & { category: GachaCategory; fetchedAt: number };

export async function readRerunCounts(uid: string): Promise<StoredRerunCount[]> {
  const db = await getDB();
  return db.select<StoredRerunCount[]>(`
    SELECT category, pool_id AS poolId, pool_name AS poolName,
           total_pull_count AS totalPullCount, fetched_at AS fetchedAt
    FROM rerun_counts WHERE uid = $1 ORDER BY category, fetched_at DESC, pool_id`, [uid]);
}

export async function saveRerunCounts(uid: string, category: GachaCategory, counts: RerunCount[], fetchedAt: number) {
  if (!counts.length) return;
  const db = await getDB();
  // One statement per response. Missing banners retain their last observation.
  await db.execute(`INSERT INTO rerun_counts (uid, category, pool_id, pool_name, total_pull_count, fetched_at)
    SELECT $1, $2, value ->> 'poolId', value ->> 'poolName', value ->> 'totalPullCount', $4
    FROM json_each($3) WHERE true
    ON CONFLICT(uid, category, pool_id) DO UPDATE SET pool_name = excluded.pool_name,
      total_pull_count = excluded.total_pull_count, fetched_at = excluded.fetched_at
    WHERE excluded.fetched_at >= rerun_counts.fetched_at`, [uid, category, JSON.stringify(counts), fetchedAt]);
}
