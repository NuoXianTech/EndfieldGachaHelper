import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useUpdater } from './useUpdater';

const fixture = vi.hoisted(() => ({ check: vi.fn(), download: vi.fn(), relaunch: vi.fn() }));
vi.mock('@tauri-apps/plugin-updater', () => ({ check: fixture.check }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: fixture.relaunch }));
beforeEach(() => {
  fixture.check.mockResolvedValue({ version: '0.6.0', downloadAndInstall: fixture.download });
  fixture.download.mockResolvedValue(undefined);
  fixture.relaunch.mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(cleanup);

it('records each failed stage and preserves native string errors', async () => {
  const view = renderHook(useUpdater);
  fixture.check.mockRejectedValueOnce('native network error');
  await act(() => view.result.current.checkForUpdate());
  expect(view.result.current.errorStage).toBe('check');
  expect(view.result.current.error).toBe('native network error');
  await act(() => view.result.current.checkForUpdate());
  expect(view.result.current.errorStage).toBeNull();
  fixture.download.mockRejectedValueOnce(new Error('disk full'));
  await act(() => view.result.current.downloadAndInstall());
  expect(view.result.current.errorStage).toBe('download');
  await act(() => view.result.current.downloadAndInstall());
  expect(view.result.current.status).toBe('ready');
  fixture.relaunch.mockRejectedValueOnce('restart rejected');
  await act(() => view.result.current.restartApp());
  expect(view.result.current.errorStage).toBe('restart');
  expect(view.result.current.error).toBe('restart rejected');
});

it('clears an old pending release after a new check reports no update', async () => {
  const view = renderHook(useUpdater);
  await act(() => view.result.current.checkForUpdate());
  fixture.check.mockResolvedValueOnce(null);
  await act(() => view.result.current.checkForUpdate());
  await act(() => view.result.current.downloadAndInstall());
  expect(fixture.download).not.toHaveBeenCalled();
  expect(view.result.current.errorStage).toBe('check');
});
