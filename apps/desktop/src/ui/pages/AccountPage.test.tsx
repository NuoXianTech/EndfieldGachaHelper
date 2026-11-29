import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AccountPage } from './AccountPage';
import '../../i18n';

const mocks = vi.hoisted(() => ({ remove: vi.fn(), refresh: vi.fn() }));
vi.mock('../../hooks/useEndfield', () => ({
  useAuth: () => ({ loading: false, error: null, authenticate: vi.fn(), clearError: vi.fn() }),
  useAccounts: () => ({
    accounts: [{ uid: '1:123', channelName: 'Fixture', roles: [{ nickName: 'Fixture', roleId: '123' }] }],
    activeUid: '1:123', selectAccount: vi.fn(), refresh: mocks.refresh,
  }),
}));
vi.mock('../../lib/storage', () => ({
  removeAccount: mocks.remove,
  parseAccountKey: () => ({ serverId: '1', roleId: '123' }),
  getAccountProviderPreference: () => 'hypergryph',
  setAccountProviderPreference: vi.fn(),
}));

beforeEach(() => {
  mocks.remove.mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(cleanup);

it('waits for deletion, prevents duplicate confirmation and refreshes after success', async () => {
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  mocks.remove.mockReturnValueOnce(pending);
  render(<AccountPage />);
  fireEvent.click(screen.getByTitle('删除账号'));
  expect(mocks.remove).not.toHaveBeenCalled();
  const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: '确认' });
  fireEvent.click(confirm);
  expect(confirm.getAttribute('aria-busy')).toBe('true');
  fireEvent.click(confirm);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(mocks.remove).toHaveBeenCalledTimes(1);
  expect(mocks.remove).toHaveBeenCalledWith('1:123');
  await act(async () => { finish(); await pending; });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});

it('shows a string database error in the confirmation dialog and allows retry', async () => {
  mocks.remove.mockRejectedValueOnce('database is locked');
  render(<AccountPage />);
  fireEvent.click(screen.getByTitle('删除账号'));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '确认' }));
  await screen.findByRole('alert');
  expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toContain('database is locked');
  expect(mocks.refresh).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '确认' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); });
  expect(mocks.remove).toHaveBeenCalledTimes(2);
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});
