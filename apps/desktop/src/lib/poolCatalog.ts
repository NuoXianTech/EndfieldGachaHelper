import { createPoolResolver, parsePoolContent, type PoolContext } from '@efgachahelper/pool-data';
import { getDB } from './db';
import { tauriFetcher } from './tauriHttp';
import { getAccountServerId } from './storage/accounts';
import type { StoredAccount } from './storage/types';

export function getPoolContext(account?: StoredAccount | null): PoolContext {
  const serverId = account ? getAccountServerId(account) : null;
  return { provider: account?.provider ?? 'hypergryph', serverId: !serverId || serverId === 'default' ? '1' : serverId, lang: 'zh-cn' };
}

let tableReady: Promise<void> | undefined;
async function cacheDatabase() {
  const db = await getDB();
  tableReady ??= db.execute('CREATE TABLE IF NOT EXISTS pool_metadata (cache_key TEXT PRIMARY KEY, data TEXT NOT NULL)').then(() => {}).catch(error => {
    tableReady = undefined;
    throw error;
  });
  await tableReady;
  return db;
}

const catalog = createPoolResolver({
  fetcher: tauriFetcher,
  read: async key => {
    const db = await cacheDatabase();
    const rows = await db.select<{ data: string }[]>('SELECT data FROM pool_metadata WHERE cache_key = $1', [key]);
    return rows[0] ? JSON.parse(rows[0].data) as unknown : null;
  },
  write: async (key, value) => {
    const db = await cacheDatabase();
    await db.execute('INSERT OR REPLACE INTO pool_metadata (cache_key, data) VALUES ($1, $2)', [key, JSON.stringify(value)]);
  },
  fallback: async poolId => {
    const response = await fetch(`/game/pools/${encodeURIComponent(poolId)}.json`);
    return response.ok ? parsePoolContent(await response.json()) : null;
  },
  onError: (poolId, error) => console.warn(`[poolCatalog] ${poolId}: using cached/bundled metadata when available`, error),
});

export function loadPoolConfig(poolId: string, context: PoolContext = getPoolContext(), signal?: AbortSignal) {
  return catalog.resolve(poolId, context, signal);
}
