import { StrictMode } from 'react';
import type { ReactNode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { UpdateInfo } from '../useUpdater';
import { UpdateProvider } from './UpdateProvider';
import { useUpdate } from './UpdateContext';

const fixture = vi.hoisted(() => ({
  native: true,
  status: 'idle',
  info: null as UpdateInfo | null,
  error: null as string | null,
  check: vi.fn<() => Promise<void>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => fixture.native }));
vi.mock('../useUpdater', () => ({
  useUpdater: () => ({
    status: fixture.status,
    updateInfo: fixture.info,
    error: fixture.error,
    checkForUpdate: fixture.check,
  }),
}));
const wrapper = ({ children }: { children: ReactNode }) => (
  <StrictMode>
    <UpdateProvider startupDelayMs={1000}>{children}</UpdateProvider>
  </StrictMode>
);
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  fixture.native = true;
  fixture.status = 'idle';
  fixture.info = null;
  fixture.error = null;
  fixture.check.mockReset().mockResolvedValue();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('keeps one startup check and reschedules periodic checks after a manual check', async () => {
  const view = renderHook(() => useUpdate(), { wrapper });
  await advance(999);
  expect(fixture.check).not.toHaveBeenCalled();
  await advance(1);
  expect(fixture.check).toHaveBeenCalledTimes(1);
  await advance(2000);
  await act(async () => {
    await view.result.current.checkForUpdate();
  });
  expect(fixture.check).toHaveBeenCalledTimes(2);
  await advance(12 * 60 * 60 * 1000 - 1);
  expect(fixture.check).toHaveBeenCalledTimes(2);
  await advance(1);
  expect(fixture.check).toHaveBeenCalledTimes(3);
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('preserves a dismissed release notice but shows a different new release', async () => {
  const view = renderHook(() => useUpdate(), { wrapper });
  await advance(1000);
  fixture.info = {
    version: '9.9.9',
    url: 'https://github.com/NuoXianTech/EndfieldGachaHelper/releases/tag/v9.9.9',
  };
  fixture.status = 'available';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(true);
  act(() => view.result.current.setToastOpen(false));
  view.rerender();
  expect(view.result.current.toastOpen).toBe(false);
  fixture.info = {
    version: '10.0.0',
    url: 'https://github.com/NuoXianTech/EndfieldGachaHelper/releases/tag/v10.0.0',
  };
  view.rerender();
  expect(view.result.current.toastOpen).toBe(true);
});

it('does not run background checks in a browser preview', async () => {
  fixture.native = false;
  renderHook(() => useUpdate(), { wrapper });
  await advance(60_000);
  expect(fixture.check).not.toHaveBeenCalled();
});

it('shows manual check errors while keeping background check failures quiet', async () => {
  const view = renderHook(() => useUpdate(), { wrapper });
  await advance(1000);
  fixture.status = 'error';
  fixture.error = 'network error';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(false);
  await act(() => view.result.current.checkForUpdate('manual'));
  expect(view.result.current.toastOpen).toBe(true);
  act(() => view.result.current.setToastOpen(false));
  expect(view.result.current.toastOpen).toBe(false);
});

it('keeps an explicit toast retry visible through checking and its no-update result', () => {
  const view = renderHook(() => useUpdate(), { wrapper });
  act(() => view.result.current.setToastOpen(true));
  fixture.status = 'checking';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(true);
  fixture.status = 'not-available';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(true);
  act(() => view.result.current.setToastOpen(false));
  expect(view.result.current.toastOpen).toBe(false);
});
