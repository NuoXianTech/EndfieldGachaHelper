import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useUpdater } from './useUpdater';

const fixture = vi.hoisted(() => ({
  check: vi.fn(),
  getVersion: vi.fn(),
  native: true,
}));
vi.mock('../lib/githubReleases', () => ({ checkGitHubRelease: fixture.check }));
vi.mock('@tauri-apps/api/app', () => ({ getVersion: fixture.getVersion }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => fixture.native }));
const release = {
  version: '0.6.0',
  url: 'https://github.com/NuoXianTech/EndfieldGachaHelper/releases/tag/v0.6.0',
};
beforeEach(() => {
  fixture.native = true;
  fixture.getVersion.mockReset().mockResolvedValue('0.5.2');
  fixture.check.mockReset().mockResolvedValue(release);
});
afterEach(cleanup);

it('compares against the installed version and exposes the release page', async () => {
  const view = renderHook(useUpdater);
  await act(() => view.result.current.checkForUpdate());
  expect(fixture.check).toHaveBeenCalledWith('0.5.2');
  expect(view.result.current.status).toBe('available');
  expect(view.result.current.updateInfo).toEqual(release);
});

it('keeps failed checks distinct from no update and can retry native string errors', async () => {
  const view = renderHook(useUpdater);
  fixture.check.mockRejectedValueOnce('native network error');
  await act(() => view.result.current.checkForUpdate());
  expect(view.result.current.status).toBe('error');
  expect(view.result.current.error).toBe('native network error');
  await act(() => view.result.current.checkForUpdate());
  expect(view.result.current.status).toBe('available');
  expect(view.result.current.error).toBeNull();
  fixture.check.mockResolvedValueOnce(null);
  await act(() => view.result.current.checkForUpdate());
  expect(view.result.current.status).toBe('not-available');
  expect(view.result.current.updateInfo).toBeNull();
});

it('uses the build version for a manual check in browser previews', async () => {
  fixture.native = false;
  const view = renderHook(useUpdater);
  await act(() => view.result.current.checkForUpdate());
  expect(fixture.getVersion).not.toHaveBeenCalled();
  expect(fixture.check).toHaveBeenCalledWith(__APP_VERSION__);
});

it('shares an in-flight check instead of sending duplicate requests', async () => {
  let finish!: (value: null) => void;
  fixture.check.mockReturnValueOnce(
    new Promise<null>((resolve) => {
      finish = resolve;
    }),
  );
  const view = renderHook(useUpdater);
  let pending!: Promise<void>;
  await act(async () => {
    pending = view.result.current.checkForUpdate();
    await view.result.current.checkForUpdate();
  });
  expect(fixture.check).toHaveBeenCalledTimes(1);
  expect(view.result.current.status).toBe('checking');
  await act(async () => {
    finish(null);
    await pending;
  });
  expect(view.result.current.status).toBe('not-available');
});
