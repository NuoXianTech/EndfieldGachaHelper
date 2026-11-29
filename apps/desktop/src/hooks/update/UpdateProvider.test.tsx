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
  errorStage: null as 'check' | 'download' | 'restart' | null,
  check: vi.fn<() => Promise<void>>(),
  invoke: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => fixture.native, invoke: fixture.invoke }));
vi.mock('../useUpdater', () => ({
  useUpdater: () => ({
    status: fixture.status,
    updateInfo: fixture.info,
    progress: 0,
    error: fixture.error,
    errorStage: fixture.errorStage,
    checkForUpdate: fixture.check,
    downloadAndInstall: vi.fn(),
    restartApp: vi.fn(),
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
  fixture.errorStage = null;
  fixture.check.mockReset().mockResolvedValue();
  fixture.invoke.mockReset().mockResolvedValue(false);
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

it('preserves a dismissed update notice but shows the ready-to-restart notice', async () => {
  const view = renderHook(() => useUpdate(), { wrapper });
  await advance(1000);
  fixture.info = { version: '9.9.9' };
  fixture.status = 'available';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(true);
  act(() => view.result.current.setToastOpen(false));
  view.rerender();
  expect(view.result.current.toastOpen).toBe(false);
  fixture.status = 'downloading';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(false);
  fixture.status = 'ready';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(true);
});

it('does not invoke native updater services in a browser', async () => {
  fixture.native = false;
  renderHook(() => useUpdate(), { wrapper });
  await advance(60_000);
  expect(fixture.check).not.toHaveBeenCalled();
  expect(fixture.invoke).not.toHaveBeenCalled();
});

it('shows manual check and download errors, while keeping background check failures quiet', async () => {
  const view = renderHook(() => useUpdate(), { wrapper });
  await advance(1000);
  fixture.status = 'error';
  fixture.error = 'network error';
  fixture.errorStage = 'check';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(false);
  await act(() => view.result.current.checkForUpdate('manual'));
  expect(view.result.current.toastOpen).toBe(true);
  act(() => view.result.current.setToastOpen(false));
  expect(view.result.current.toastOpen).toBe(false);
  fixture.status = 'available';
  fixture.info = { version: '0.6.0' };
  view.rerender();
  act(() => view.result.current.setToastOpen(false));
  fixture.status = 'error';
  fixture.errorStage = 'download';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(true);
  act(() => view.result.current.setToastOpen(false));
  fixture.errorStage = 'restart';
  view.rerender();
  expect(view.result.current.toastOpen).toBe(true);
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
