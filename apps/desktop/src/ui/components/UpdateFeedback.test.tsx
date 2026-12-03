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
    error: null,
    hasUpdate: false,
    lastCheckedAt: null,
    nextAutoCheckAt: null,
    checkForUpdate: vi.fn().mockResolvedValue(undefined),
    toastOpen: true,
    setToastOpen: vi.fn(),
  };
});
afterEach(cleanup);

it('offers retry and a release-page fallback when GitHub cannot be checked', async () => {
  state.status = 'error';
  state.error = 'request failed: https://example.test/' + 'x'.repeat(300);
  render(
    <UpdateContext.Provider value={state}>
      <UpdateFeedback />
    </UpdateContext.Provider>,
  );
  expect(screen.getByRole('alert').textContent).toContain('失败');
  expect(screen.getByRole('alert').textContent).not.toContain('https://');
  expect(document.querySelector('details')?.open).toBe(false);
  expect(screen.getByText(state.error)).toBeTruthy();
  expect(screen.getByRole('link', { name: '打开 GitHub 发布页' }).getAttribute('href')).toBe(
    'https://github.com/NuoXianTech/EndfieldGachaHelper/releases',
  );
  fireEvent.click(screen.getByRole('button', { name: '重新检查' }));
  await waitFor(() => expect(state.checkForUpdate).toHaveBeenCalledWith('manual'));
});

it('links to the detected release for manual download and renders notes as text', () => {
  state.status = 'available';
  state.updateInfo = {
    version: '0.6.0',
    url: 'https://github.com/NuoXianTech/EndfieldGachaHelper/releases/tag/v0.6.0',
    body: '<script>example</script>',
  };
  render(
    <UpdateContext.Provider value={state}>
      <UpdateFeedback />
    </UpdateContext.Provider>,
  );
  const link = screen.getByRole('link', { name: '前往 GitHub 下载' });
  expect(link.getAttribute('href')).toBe(state.updateInfo.url);
  expect(link.getAttribute('target')).toBe('_blank');
  expect(screen.getByText('<script>example</script>')).toBeTruthy();
  expect(document.querySelector('script')).toBeNull();
  expect(screen.queryByRole('button', { name: '下载更新' })).toBeNull();
  expect(screen.queryByRole('button', { name: '立即重启' })).toBeNull();
});

it('keeps error feedback in the floating notice without duplicating the About panel', () => {
  state.status = 'error';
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
