import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CloudSyncPage } from './CloudSyncPage';
import '../../i18n';

const fixture = vi.hoisted(() => ({
  sync: vi.fn(),
  deleteAll: vi.fn(),
  deleteAccount: vi.fn(),
  logout: vi.fn(),
  syncError: null as string | null,
}));
vi.mock('../../hooks/useSync', () => ({
  useSyncConfig: () => ({
    status: 'disabled',
    user: { email: 'test@example.com' },
    isLoggedIn: true,
    autoSync: false,
    lastSyncAt: null,
    syncError: fixture.syncError,
  }),
  useSyncAuth: () => ({
    manualSync: fixture.sync,
    deleteAllCloudData: fixture.deleteAll,
    deleteAccount: fixture.deleteAccount,
    logout: fixture.logout,
    toggleAutoSync: vi.fn(),
    loading: false,
  }),
  useSyncHealth: () => ({ isHealthy: true, checking: false, checkHealth: vi.fn() }),
  useCloudSyncStatus: () => ({ status: { accounts: [] }, refresh: vi.fn() }),
}));
vi.mock('../components/SyncAuthModal', () => ({ SyncAuthModal: () => null }));

beforeEach(() => {
  fixture.syncError = null;
  fixture.sync.mockResolvedValue({
    success: false,
    uploaded: { characters: 0, weapons: 0 },
    downloaded: { characters: 0, weapons: 0 },
  });
});
afterEach(cleanup);
const openPage = () =>
  render(
    <MemoryRouter>
      <CloudSyncPage />
    </MemoryRouter>,
  );

it('keeps deletion actions behind their own confirmation dialogs', () => {
  openPage();
  fireEvent.click(screen.getByRole('button', { name: '删除所有云端数据' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(fixture.deleteAll).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  fireEvent.click(screen.getByRole('button', { name: '注销账号' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(fixture.deleteAccount).not.toHaveBeenCalled();
});

it('shows the concrete sync error once and keeps logout separate from deletion', () => {
  fixture.syncError = '同步失败：disk is full';
  openPage();
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getByRole('alert').textContent).toBe(fixture.syncError);
  fireEvent.click(screen.getByRole('button', { name: '退出登录' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(fixture.logout).not.toHaveBeenCalled();
  expect(fixture.deleteAccount).not.toHaveBeenCalled();
});
