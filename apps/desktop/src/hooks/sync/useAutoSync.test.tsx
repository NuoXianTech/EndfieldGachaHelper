import { StrictMode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoSync } from './useAutoSync';
import { notifyStorageChange } from '../../lib/storage/events';

const state = vi.hoisted(() => ({
  config: { isLoggedIn: true, autoSync: true, user: { id: 'user-A' } },
  auth: { manualSync: vi.fn<() => Promise<{ success: boolean }>>(), loading: false },
}));

vi.mock('./config', () => ({ AUTO_SYNC_INTERVAL: 300_000 }));
vi.mock('./useSyncConfig', () => ({ useSyncConfig: () => state.config }));
vi.mock('./useSyncAuth', () => ({ useSyncAuth: () => state.auth }));

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

beforeEach(() => {
  vi.useFakeTimers();
  state.config = { isLoggedIn: true, autoSync: true, user: { id: 'user-A' } };
  state.auth = { manualSync: vi.fn<() => Promise<{ success: boolean }>>().mockResolvedValue({ success: true }), loading: false };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useAutoSync', () => {
  it('runs once after StrictMode replays the startup effect', async () => {
    const { unmount } = renderHook(() => useAutoSync(), { wrapper: StrictMode });
    await advance(1999);
    expect(state.auth.manualSync).not.toHaveBeenCalled();
    await advance(1);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(1);
    await advance(298_000);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(2);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('uses the latest callback without cancelling startup or pending record changes', async () => {
    const { rerender } = renderHook(() => useAutoSync());
    await advance(1000);
    const first = state.auth.manualSync;
    state.auth.manualSync = vi.fn<() => Promise<{ success: boolean }>>().mockResolvedValue({ success: true });
    rerender();
    await advance(1000);
    expect(first).not.toHaveBeenCalled();
    expect(state.auth.manualSync).toHaveBeenCalledTimes(1);

    notifyStorageChange({ keys: ['gachaRecords'], reason: 'saveGachaRecords' });
    await advance(1000);
    const second = state.auth.manualSync;
    state.auth.manualSync = vi.fn<() => Promise<{ success: boolean }>>().mockResolvedValue({ success: true });
    rerender();
    await advance(2000);
    expect(second).toHaveBeenCalledTimes(1);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(1);
  });

  it('debounces local changes and ignores cloud writeback and unrelated events', async () => {
    renderHook(() => useAutoSync());
    await advance(2000);
    state.auth.manualSync.mockClear();
    notifyStorageChange({ keys: ['gachaRecords'], reason: 'cloudSync' });
    notifyStorageChange({ keys: ['accounts'], reason: 'saveAccount' });
    await advance(3000);
    expect(state.auth.manualSync).not.toHaveBeenCalled();

    notifyStorageChange({ keys: ['gachaRecords'], reason: 'saveGachaRecords' });
    await advance(1000);
    notifyStorageChange({ keys: ['weaponRecords'], reason: 'saveWeaponRecords' });
    await advance(2999);
    expect(state.auth.manualSync).not.toHaveBeenCalled();
    await advance(1);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(1);
  });

  it('stops on disable/logout/unmount and schedules when enabled or a new user signs in', async () => {
    state.config.autoSync = false;
    const { rerender, unmount } = renderHook(() => useAutoSync());
    await advance(300_000);
    expect(state.auth.manualSync).not.toHaveBeenCalled();
    state.config.autoSync = true;
    rerender();
    await advance(2000);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(1);

    notifyStorageChange({ keys: ['gachaRecords'] });
    state.config.autoSync = false;
    rerender();
    await advance(300_000);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(1);

    state.config.autoSync = true;
    rerender();
    await advance(1000);
    state.config.isLoggedIn = false;
    rerender();
    await advance(300_000);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(1);

    state.config = { isLoggedIn: true, autoSync: true, user: { id: 'user-B' } };
    rerender();
    await advance(2000);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(2);
    unmount();
    notifyStorageChange({ keys: ['weaponRecords'] });
    await advance(300_000);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not overlap automatic sync runs', async () => {
    let finish: ((value: { success: boolean }) => void) | undefined;
    state.auth.manualSync.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    renderHook(() => useAutoSync());
    await advance(2000);
    notifyStorageChange({ keys: ['gachaRecords'] });
    await advance(300_000);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(1);
    await act(async () => { finish?.({ success: true }); await Promise.resolve(); });
    notifyStorageChange({ keys: ['weaponRecords'] });
    await advance(3000);
    expect(state.auth.manualSync).toHaveBeenCalledTimes(2);
  });
});
