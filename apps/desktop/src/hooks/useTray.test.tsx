import { StrictMode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useTray } from './useTray';

const fixture = vi.hoisted(() => ({ listen: vi.fn<() => Promise<() => void>>() }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({ listen: fixture.listen }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }));
vi.mock('@tauri-apps/plugin-process', () => ({ exit: vi.fn() }));
vi.mock('../lib/storage', () => ({ getCloseBehavior: () => null, setCloseBehavior: vi.fn() }));
vi.mock('./sync', () => ({
  getSyncConfig: () => ({}),
  updateSyncConfig: vi.fn(),
  notifySyncChange: vi.fn(),
}));
afterEach(cleanup);

it('unsubscribes listeners that finish registering after StrictMode cleanup', async () => {
  const registrations: Array<{
    resolve: (unlisten: () => void) => void;
    unlisten: ReturnType<typeof vi.fn<() => void>>;
  }> = [];
  fixture.listen.mockImplementation(
    () =>
      new Promise((resolve) => {
        registrations.push({ resolve, unlisten: vi.fn<() => void>() });
      }),
  );
  const view = renderHook(() => useTray(), { wrapper: StrictMode });
  expect(registrations).toHaveLength(8);
  await act(async () => {
    registrations.forEach(({ resolve, unlisten }) => resolve(unlisten));
    await Promise.resolve();
  });
  registrations.slice(0, 4).forEach(({ unlisten }) => expect(unlisten).toHaveBeenCalledTimes(1));
  registrations.slice(4).forEach(({ unlisten }) => expect(unlisten).not.toHaveBeenCalled());
  view.unmount();
  registrations.forEach(({ unlisten }) => expect(unlisten).toHaveBeenCalledTimes(1));
});
