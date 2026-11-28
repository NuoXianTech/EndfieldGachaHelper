import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { StoredAccount } from '../../../lib/storage/types';
import { RecordTransferPanel } from './RecordTransferPanel';

const mock = vi.hoisted(() => ({ importJSON: vi.fn(), importXLSX: vi.fn(), exportFile: vi.fn(), save: vi.fn(), writeText: vi.fn(), writeFile: vi.fn() }));
vi.mock('../../../lib/recordTransfer', () => ({ importEndfieldJSON: mock.importJSON, importEndfieldXLSX: mock.importXLSX, exportEndfield: mock.exportFile }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: mock.save }));
vi.mock('@tauri-apps/plugin-fs', () => ({ writeTextFile: mock.writeText, writeFile: mock.writeFile }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const account: StoredAccount = { uid: '1:100', roleId: '100', serverId: '1', roles: [], channelName: 'test', addedAt: 0 };
afterEach(cleanup);

it('offers JSON bundle import without a selected account but requires one for raw XLSX and export', () => {
  render(<RecordTransferPanel account={undefined} onMessage={vi.fn()} />);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'settings.compatImportJSON' }).disabled).toBe(false);
  for (const key of ['compatExportJSON', 'compatExportXLSX', 'compatImportXLSX']) {
    expect(screen.getByRole<HTMLButtonElement>('button', { name: `settings.${key}` }).disabled).toBe(true);
  }
});

it('uses the account captured when the picker opens and shows import results', async () => {
  mock.importJSON.mockResolvedValue({ charRecords: 1, weaponRecords: 2, duplicates: 3, skippedRewards: 0 });
  const onMessage = vi.fn();
  const view = render(<RecordTransferPanel account={account} onMessage={onMessage} />);
  fireEvent.click(screen.getByRole('button', { name: 'settings.compatImportJSON' }));
  view.rerender(<RecordTransferPanel account={{ ...account, uid: '1:200' }} onMessage={onMessage} />);
  const file = new File(['\uFEFF{"character":{},"weapon":{}}'], 'reference.json');
  fireEvent.change(screen.getByLabelText('settings.compatImportFile'), { target: { files: [file] } });
  await waitFor(() => expect(mock.importJSON).toHaveBeenCalledWith({ character: {}, weapon: {} }, account));
  expect(onMessage).toHaveBeenCalledWith({ type: 'success', text: 'settings.compatImportSuccess' });
});

it('writes XLSX as binary and leaves cancelled exports unwritten', async () => {
  const bytes = new Uint8Array([80, 75]);
  mock.exportFile.mockResolvedValue({ contents: bytes, filename: 'records.xlsx' });
  mock.save.mockResolvedValue('D:/records.xlsx');
  const onMessage = vi.fn();
  render(<RecordTransferPanel account={account} onMessage={onMessage} />);
  fireEvent.click(screen.getByRole('button', { name: 'settings.compatExportXLSX' }));
  await waitFor(() => expect(mock.writeFile).toHaveBeenCalledWith('D:/records.xlsx', bytes));
  await waitFor(() => expect(onMessage).toHaveBeenCalled());
  mock.save.mockResolvedValue(null);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'settings.compatExportXLSX' }));
    await Promise.resolve();
  });
  expect(mock.writeFile).toHaveBeenCalledTimes(1);
});
