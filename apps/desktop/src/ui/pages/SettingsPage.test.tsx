import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SettingsPage } from './SettingsPage';
import '../../i18n';

const fixture = vi.hoisted(() => ({ save: vi.fn(), write: vi.fn(), reveal: vi.fn(), records: [] }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: fixture.save }));
vi.mock('@tauri-apps/plugin-fs', () => ({ writeTextFile: fixture.write }));
vi.mock('@tauri-apps/plugin-opener', () => ({ revealItemInDir: fixture.reveal }));
vi.mock('../../hooks/useEndfield', () => ({
  useAccounts: () => ({ activeUid: null, activeAccount: null, accounts: fixture.records }),
  useGachaRecordsData: () => ({ gachaRecords: fixture.records, weaponRecords: fixture.records }),
}));
vi.mock('../../hooks/useSync', () => ({ markForceFullDownload: vi.fn() }));
vi.mock('../../lib/storage', () => ({
  exportData: () =>
    Promise.resolve({ schemaVersion: 2, accounts: [], records: [], weaponRecords: [] }),
  exportAllRecordsToCSV: () => Promise.resolve('name,rarity\n示例,6'),
  getGachaRecords: () => Promise.resolve([]),
  getWeaponRecords: () => Promise.resolve([]),
  getCloseBehavior: () => null,
  clearCloseBehavior: vi.fn(),
  clearGachaRecords: vi.fn(),
  clearWeaponRecords: vi.fn(),
  importData: vi.fn(),
  importRecordsFromCSV: vi.fn(),
}));
beforeEach(() => {
  fixture.save.mockResolvedValue('C:\\Exports\\records.json');
  fixture.write.mockResolvedValue(undefined);
  fixture.reveal.mockResolvedValue(undefined);
});
afterEach(cleanup);
const openSettings = () =>
  render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>,
  );

it('shows success only after writing and keeps the file action usable after a folder error', async () => {
  let finish!: () => void;
  fixture.write.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  openSettings();
  fireEvent.click(screen.getByRole('button', { name: '导出 JSON' }));
  await waitFor(() => expect(fixture.write).toHaveBeenCalled());
  expect(screen.queryByRole('status')).toBeNull();
  await act(() => {
    finish();
    return Promise.resolve();
  });
  expect((await screen.findByRole('status')).textContent).toBe('数据导出成功');
  fixture.reveal.mockRejectedValueOnce(new Error('missing folder'));
  fireEvent.click(screen.getByRole('button', { name: '打开文件夹' }));
  expect((await screen.findByRole('alert')).textContent).toContain('无法打开文件夹');
  expect(fixture.reveal).toHaveBeenCalledWith('C:\\Exports\\records.json');
  fireEvent.click(screen.getByRole('button', { name: '打开文件夹' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  expect(screen.queryByRole('status')).toBeNull();
});

it('does not report success after cancel or write failure', async () => {
  fixture.save.mockResolvedValueOnce(null);
  openSettings();
  fireEvent.click(screen.getByRole('button', { name: '导出 JSON' }));
  await waitFor(() =>
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '导出 JSON' }).disabled).toBe(
      false,
    ),
  );
  expect(fixture.write).not.toHaveBeenCalled();
  expect(screen.queryByRole('status')).toBeNull();
  fixture.write.mockRejectedValueOnce(new Error('disk full'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: '导出 JSON' }));
  expect((await screen.findByRole('alert')).textContent).toContain('导出失败');
  expect(screen.queryByRole('button', { name: '打开文件夹' })).toBeNull();
});

it('preserves the CSV BOM and displays the chosen filename', async () => {
  fixture.save.mockResolvedValue('C:\\Exports\\records.csv');
  openSettings();
  fireEvent.click(screen.getByRole('button', { name: '导出 CSV' }));
  expect((await screen.findByRole('status')).textContent).toBe('CSV 导出成功');
  expect(fixture.write).toHaveBeenCalledWith(
    'C:\\Exports\\records.csv',
    '\uFEFFname,rarity\n示例,6',
  );
  expect(screen.getByText('records.csv')).toBeTruthy();
});
