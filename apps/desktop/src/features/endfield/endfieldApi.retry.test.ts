// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { fetchAllCharPoolRecords, fetchAllWeaponPoolRecords, type FetchAllPoolRecordsOptions, type FetchLike } from './endfieldApi';

const fetchRecords = (category: 'char' | 'weapon', options: FetchAllPoolRecordsOptions) =>
  category === 'char'
    ? fetchAllCharPoolRecords('fixture', 'E_CharacterGachaPoolType_Special', options)
    : fetchAllWeaponPoolRecords('fixture', undefined, { ...options, weaponPoolIds: ['rerun_wpn_a', 'rerun_wpn_b'] });
const page = (seqId: string, hasMore: boolean) => Response.json({ code: 0, data: { list: [{ seqId, poolId: 'fixture' }], hasMore } });
afterEach(() => vi.useRealTimers());

it.each(['char', 'weapon'] as const)('retries the same %s page twice without duplicate progress or lost query parameters', async category => {
  const urls: URL[] = [];
  let attempts = 0;
  const onProgress = vi.fn();
  const fetcher: FetchLike = input => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    urls.push(url);
    if (!url.searchParams.has('seq_id')) return Promise.resolve(page('200', true));
    attempts++;
    if (attempts === 1) return Promise.reject(new TypeError('Failed to fetch'));
    if (attempts === 2) return Promise.resolve(new Response(null, { status: 503 }));
    return Promise.resolve(page('100', false));
  };
  const records = await fetchRecords(category, { fetcher, onProgress, provider: 'gryphline', serverId: '2', minDelayMs: 0, maxDelayMs: 0 });
  expect(records.map(record => record.seqId)).toEqual(['200', '100']);
  expect(urls).toHaveLength(4);
  expect(new Set(urls.slice(1).map(url => url.href)).size).toBe(1);
  expect(urls[1]?.searchParams.get('seq_id')).toBe('200');
  expect(urls.every(url => url.hostname === 'ef-webview.gryphline.com' && url.searchParams.get('server_id') === '2')).toBe(true);
  expect(urls[1]?.searchParams.get(category === 'char' ? 'pool_type' : 'pool_ids')).toBe(
    category === 'char' ? 'E_CharacterGachaPoolType_Special' : 'rerun_wpn_a,rerun_wpn_b',
  );
  expect(onProgress.mock.calls).toEqual([[1, false], [2, false]]);
});

it.each(['char', 'weapon'] as const)('stops a failed %s page after three attempts and does not return partial records', async category => {
  let attempts = 0;
  const lastError = new Error('page unavailable');
  const fetcher: FetchLike = input => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (!url.searchParams.has('seq_id')) return Promise.resolve(page('200', true));
    attempts++;
    return Promise.reject(lastError);
  };
  await expect(fetchRecords(category, { fetcher, minDelayMs: 0, maxDelayMs: 0 })).rejects.toBe(lastError);
  expect(attempts).toBe(3);
});

it('waits progressively longer between failed attempts', async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn<FetchLike>().mockRejectedValue(new Error('offline'));
  const assertion = expect(fetchRecords('char', { fetcher, minDelayMs: 1000, maxDelayMs: 1000 })).rejects.toThrow('offline');
  await vi.advanceTimersByTimeAsync(0);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(999);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1999);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await assertion;
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it.each(['char', 'weapon'] as const)('cancels %s retry backoff immediately without another request', async category => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const fetcher = vi.fn<FetchLike>().mockRejectedValue(new Error('offline'));
  const assertion = expect(fetchRecords(category, { fetcher, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  await vi.advanceTimersByTimeAsync(0);
  controller.abort();
  await assertion;
  await vi.runAllTimersAsync();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([400, 401, 403, 404])('does not retry HTTP %s client errors', async status => {
  const fetcher = vi.fn<FetchLike>().mockResolvedValue(new Response(null, { status }));
  await expect(fetchRecords('char', { fetcher, minDelayMs: 0, maxDelayMs: 0 })).rejects.toMatchObject({ status });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('does not retry a fetcher AbortError even when no signal was supplied', async () => {
  const fetcher = vi.fn<FetchLike>().mockRejectedValue(new DOMException('Aborted', 'AbortError'));
  await expect(fetchRecords('weapon', { fetcher, minDelayMs: 0, maxDelayMs: 0 })).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
