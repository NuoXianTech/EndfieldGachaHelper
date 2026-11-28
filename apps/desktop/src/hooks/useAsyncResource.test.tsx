import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAsyncResource } from './useAsyncResource';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
afterEach(cleanup);

it('hides previous-account data immediately and ignores a late response after switching', async () => {
  const first = deferred<string>();
  const second = deferred<string>();
  const loadA = vi.fn(() => first.promise);
  const loadB = vi.fn(() => second.promise);
  const view = renderHook(({ account, load }) => useAsyncResource(account, load), {
    initialProps: { account: 'A', load: loadA },
  });
  const staleRefresh = view.result.current.refresh;
  view.rerender({ account: 'B', load: loadB });
  expect(view.result.current.data).toBeNull();
  expect(view.result.current.loading).toBe(true);
  await act(async () => {
    second.resolve('B records');
    await second.promise;
  });
  expect(view.result.current.data).toBe('B records');
  await act(async () => {
    first.resolve('A records');
    await first.promise;
    await staleRefresh();
  });
  expect(loadA).toHaveBeenCalledTimes(1);
  expect(view.result.current.data).toBe('B records');
});

it('keeps only the newest refresh result when requests finish out of order', async () => {
  const older = deferred<string>();
  const newer = deferred<string>();
  const load = vi
    .fn<() => Promise<string>>()
    .mockResolvedValueOnce('initial')
    .mockReturnValueOnce(older.promise)
    .mockReturnValueOnce(newer.promise);
  const view = renderHook(() => useAsyncResource('A', load));
  await waitFor(() => expect(view.result.current.data).toBe('initial'));
  let refreshA!: Promise<void>;
  let refreshB!: Promise<void>;
  act(() => {
    refreshA = view.result.current.refresh();
    refreshB = view.result.current.refresh();
  });
  expect(view.result.current.loading).toBe(true);
  await act(async () => {
    newer.resolve('newest');
    await refreshB;
  });
  await act(async () => {
    older.resolve('older');
    await refreshA;
  });
  expect(view.result.current.data).toBe('newest');
  expect(view.result.current.loading).toBe(false);
});

it('handles failures, retries, and logout without retaining another user’s data', async () => {
  const load = vi
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue('recovered');
  const initialProps: { key: string | null } = { key: 'A' };
  const view = renderHook(({ key }) => useAsyncResource(key, load), { initialProps });
  await waitFor(() => expect(view.result.current.error).toBe('offline'));
  await act(async () => {
    await view.result.current.refresh();
  });
  expect(view.result.current.data).toBe('recovered');
  view.rerender({ key: null });
  expect(view.result.current.data).toBeNull();
  expect(view.result.current.error).toBeNull();
  expect(view.result.current.loading).toBe(false);
});

it('does not launch a captured refresh after unmount', async () => {
  const load = vi.fn<() => Promise<string>>().mockResolvedValue('records');
  const view = renderHook(() => useAsyncResource('A', load));
  await waitFor(() => expect(view.result.current.data).toBe('records'));
  const refresh = view.result.current.refresh;
  view.unmount();
  await refresh();
  expect(load).toHaveBeenCalledTimes(1);
});
