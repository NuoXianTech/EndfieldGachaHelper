import { canRefreshPool, parsePoolContent, poolCacheKey, type PoolConfig, type PoolContext } from './content';

export type CachedPool = { schemaVersion: 1; fetchedAt: number; config: PoolConfig };
export type PoolResolverOptions = {
  fetcher: typeof fetch;
  read: (key: string) => Promise<unknown>;
  write: (key: string, value: CachedPool) => Promise<void>;
  fallback: (poolId: string, context: PoolContext) => Promise<PoolConfig | null>;
  now?: () => number;
  onError?: (poolId: string, error: unknown) => void;
};

/** Runtime-neutral cache; SQLite and server files use the same refresh/fallback rules. */
export function createPoolResolver(options: PoolResolverOptions) {
  const memory = new Map<string, CachedPool | null>();
  const retryAfter = new Map<string, number>();
  const pending = new Map<string, Promise<PoolConfig | null>>();
  const bundled = new Map<string, Promise<PoolConfig | null>>();
  let activeRequests = 0;
  const waiting: Array<() => void> = [];
  const now = options.now ?? Date.now;

  async function request(url: string, signal?: AbortSignal) {
    if (activeRequests >= 3) await new Promise<void>((resolve, reject) => {
      const start = () => {
        signal?.removeEventListener('abort', cancel);
        resolve();
      };
      const cancel = () => {
        const index = waiting.indexOf(start);
        if (index >= 0) waiting.splice(index, 1);
        const reason: unknown = signal?.reason;
        reject(reason instanceof Error ? reason : new DOMException('Aborted', 'AbortError'));
      };
      waiting.push(start);
      signal?.addEventListener('abort', cancel, { once: true });
      if (signal?.aborted) cancel();
    });
    else activeRequests++;
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    const timer = setTimeout(() => controller.abort(new Error('Pool content request timed out')), 8000);
    signal?.addEventListener('abort', abort, { once: true });
    try {
      signal?.throwIfAborted();
      const response = await options.fetcher(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Pool content HTTP ${response.status}`);
      return parsePoolContent(await response.json());
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      const next = waiting.shift();
      if (next) next();
      else activeRequests--;
    }
  }

  async function load(poolId: string, context: PoolContext, signal?: AbortSignal): Promise<PoolConfig | null> {
    signal?.throwIfAborted();
    const key = poolCacheKey(poolId, context);
    if (!memory.has(key)) {
      let cached: CachedPool | null = null;
      try {
        const value = await options.read(key) as Partial<CachedPool> | null;
        const config = parsePoolContent({ code: 0, data: value?.config });
        if (value?.schemaVersion === 1 && typeof value.fetchedAt === 'number' && Number.isFinite(value.fetchedAt) && config) cached = { schemaVersion: 1, fetchedAt: value.fetchedAt, config };
      } catch (error) { options.onError?.(poolId, error); }
      if (!memory.has(key)) memory.set(key, cached);
    }
    let cached = memory.get(key);
    const roster = cached?.config.pool;
    const checkOldCache = roster && ['extra', 'joint'].includes(roster.pool_type ?? '') &&
      roster.up6_ids.length === 1 && !roster.rotate_reward_item_list?.length;
    let fallback = cached?.config ?? null;
    if (!cached || checkOldCache) {
      try {
        if (!bundled.has(key)) bundled.set(key, options.fallback(poolId, context));
        const snapshot = await bundled.get(key);
        if (!cached || !canRefreshPool(snapshot, cached.config)) {
          cached = null;
          fallback = snapshot ?? null;
        }
      }
      catch (error) {
        bundled.delete(key);
        options.onError?.(poolId, error);
      }
    }
    if (cached && now() - cached.fetchedAt < 24 * 60 * 60 * 1000 && cached.fetchedAt <= now()) return cached.config;
    if ((retryAfter.get(key) ?? 0) > now()) return fallback;
    signal?.throwIfAborted();
    try {
      // The official CN weapon content endpoint uses server 1 even for other
      // channel server IDs; international content keeps the account's server.
      const serverId = context.provider === 'hypergryph' && /^(weponbox|weaponbox|rerun_wpn)_/.test(poolId) ? '1' : context.serverId;
      const query = new URLSearchParams({ lang: context.lang ?? 'zh-cn', server_id: serverId, pool_id: poolId });
      const config = await request(`https://ef-webview.${context.provider}.com/api/content?${query}`, signal);
      if (!config || !canRefreshPool(fallback, config)) throw new Error('Pool content unavailable or incomplete');
      const value: CachedPool = { schemaVersion: 1, fetchedAt: now(), config };
      memory.set(key, value);
      retryAfter.delete(key);
      try { await options.write(key, value); }
      catch (error) { options.onError?.(poolId, error); }
      return config;
    } catch (error) {
      signal?.throwIfAborted();
      retryAfter.set(key, now() + 5 * 60 * 1000);
      options.onError?.(poolId, error);
      return fallback;
    }
  }

  return {
    resolve(poolId: string, context: PoolContext, signal?: AbortSignal): Promise<PoolConfig | null> {
      if (!/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(poolId) || poolId.length > 160 || !['hypergryph', 'gryphline'].includes(context.provider) || !/^\d+$/.test(context.serverId)) return Promise.resolve(null);
      const key = poolCacheKey(poolId, context);
      // Cancellable callers own their request so one cancelled sync cannot abort a page load.
      if (signal) return load(poolId, context, signal);
      const existing = pending.get(key);
      if (existing) return existing;
      const task = load(poolId, context).finally(() => pending.delete(key));
      pending.set(key, task);
      return task;
    },
  };
}
