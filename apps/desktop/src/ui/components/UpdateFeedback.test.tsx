import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { UpdateContext, type UpdateState } from '../../hooks/update/UpdateContext';
import { UpdateFeedback } from './UpdateFeedback';
import { UpdateToast } from './UpdateToast';
import '../../i18n';

let state: UpdateState;
beforeEach(() => {
  state = {
    status: 'idle',
    updateInfo: null,
    progress: 0,
    error: null,
    errorStage: null,
    isPortable: false,
    hasUpdate: false,
    lastCheckedAt: null,
    nextAutoCheckAt: null,
    checkForUpdate: vi.fn().mockResolvedValue(undefined),
    downloadAndInstall: vi.fn().mockResolvedValue(undefined),
    restartApp: vi.fn().mockResolvedValue(undefined),
    toastOpen: true,
    setToastOpen: vi.fn(),
  };
});
afterEach(cleanup);

it.each(['check', 'download', 'restart'] as const)(
  'retries the failed %s operation and keeps raw errors in details',
  async (stage) => {
    state.status = 'error';
    state.errorStage = stage;
    state.error = 'request failed: https://example.test/' + 'x'.repeat(300);
    state.updateInfo = { version: '0.6.0' };
    render(
      <UpdateContext.Provider value={state}>
        <UpdateFeedback />
      </UpdateContext.Provider>,
    );
    expect(screen.getByRole('alert').textContent).toContain('失败');
    expect(screen.getByRole('alert').textContent).not.toContain('https://');
    expect(document.querySelector('details')?.open).toBe(false);
    expect(screen.getByText(state.error)).toBeTruthy();
    const name = stage === 'check' ? '重新检查' : stage === 'download' ? '重试下载' : '重试重启';
    fireEvent.click(screen.getByRole('button', { name }));
    const action =
      stage === 'check'
        ? state.checkForUpdate
        : stage === 'download'
          ? state.downloadAndInstall
          : state.restartApp;
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
  },
);

it('limits portable updates to manual download links', () => {
  state.status = 'available';
  state.isPortable = true;
  state.updateInfo = { version: '0.6.0', body: '<script>example</script>' };
  render(
    <UpdateContext.Provider value={state}>
      <UpdateFeedback />
    </UpdateContext.Provider>,
  );
  expect(screen.queryByRole('button', { name: '下载更新' })).toBeNull();
  expect(screen.getByRole('link', { name: 'GitHub 下载' }).getAttribute('href')).toContain(
    '/releases',
  );
  expect(screen.getByText('<script>example</script>')).toBeTruthy();
  expect(document.querySelector('script')).toBeNull();
});

it('shows bounded progress then a single restart action', async () => {
  state.status = 'downloading';
  state.progress = 104;
  const view = render(
    <UpdateContext.Provider value={state}>
      <UpdateFeedback />
    </UpdateContext.Provider>,
  );
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  expect(screen.queryByRole('button')).toBeNull();
  view.rerender(
    <UpdateContext.Provider value={{ ...state, status: 'ready' }}>
      <UpdateFeedback />
    </UpdateContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: '立即重启' }));
  await waitFor(() => expect(state.restartApp).toHaveBeenCalledTimes(1));
});

it('keeps error feedback in the floating notice without duplicating the About panel', () => {
  state.status = 'error';
  state.errorStage = 'download';
  state.error = 'network';
  const view = render(
    <MemoryRouter initialEntries={['/stats']}>
      <UpdateContext.Provider value={state}>
        <UpdateToast />
      </UpdateContext.Provider>
    </MemoryRouter>,
  );
  expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  expect(state.setToastOpen).toHaveBeenCalledWith(false);
  view.unmount();
  render(
    <MemoryRouter initialEntries={['/about']}>
      <UpdateContext.Provider value={state}>
        <UpdateToast />
      </UpdateContext.Provider>
    </MemoryRouter>,
  );
  expect(screen.queryByRole('alert')).toBeNull();
});
