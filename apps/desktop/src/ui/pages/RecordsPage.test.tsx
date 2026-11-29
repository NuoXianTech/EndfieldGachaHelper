import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import type { GachaRecord } from '../../lib/storage';
import { RecordsPage } from './RecordsPage';
import '../../i18n';

const fixture = vi.hoisted(() => ({ uid: 'A', records: [] as GachaRecord[] }));
vi.mock('../../hooks/useEndfield', () => ({
  useAccounts: () => ({
    activeUid: fixture.uid,
    activeAccount: { uid: fixture.uid, roles: [], channelName: 'test' },
    loading: false,
  }),
  useGachaRecordsData: () => ({ gachaRecords: fixture.records, weaponRecords: [], loading: false }),
}));
afterEach(cleanup);

const makeRecord = (id: number, name: string, uid = 'A', rarity = 6): GachaRecord => ({
  uid,
  recordUid: String(id),
  fetchedAt: 0,
  category: 'character',
  poolId: 'special_1',
  poolName: 'Featured',
  charName: name,
  charId: 'chr_0013_aglina',
  rarity,
  isFree: false,
  isNew: false,
  gachaTs: '1000',
  seqId: String(id),
});

it('opens timeline links with search and rarity filters applied, excluding other accounts', () => {
  fixture.uid = 'A';
  fixture.records = [
    makeRecord(1, '洁尔佩塔'),
    makeRecord(2, '低星', 'A', 4),
    makeRecord(3, '另一账号', 'B'),
  ];
  render(
    <MemoryRouter initialEntries={['/records?rarity=6&search=洁尔佩塔']}>
      <RecordsPage />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole<HTMLInputElement>('textbox', { name: '搜索干员、武器或卡池' }).value,
  ).toBe('洁尔佩塔');
  expect(screen.getByRole('combobox', { name: '星级筛选' }).textContent).toBe('6星');
  expect(screen.getByText('洁尔佩塔')).toBeTruthy();
  expect(screen.queryByText('低星')).toBeNull();
  expect(screen.queryByText('另一账号')).toBeNull();
});

it('clamps pagination and hides old-account rows immediately after switching account', () => {
  fixture.uid = 'A';
  fixture.records = Array.from({ length: 21 }, (_, index) => makeRecord(index, `A-${index}`));
  const view = render(
    <MemoryRouter>
      <RecordsPage />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: '末页' }));
  expect(screen.getByText('A-0')).toBeTruthy();
  fixture.uid = 'B';
  view.rerender(
    <MemoryRouter>
      <RecordsPage />
    </MemoryRouter>,
  );
  expect(screen.queryByText('A-0')).toBeNull();
  fixture.records = [makeRecord(30, 'B-only', 'B')];
  view.rerender(
    <MemoryRouter>
      <RecordsPage />
    </MemoryRouter>,
  );
  expect(screen.getByText('B-only')).toBeTruthy();
});

it('keeps the current record range visible when changing page size', async () => {
  fixture.uid = 'A';
  fixture.records = Array.from({ length: 45 }, (_, index) => makeRecord(index, `A-${index}`));
  render(
    <MemoryRouter>
      <RecordsPage />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  expect(screen.getByText('A-24')).toBeTruthy();
  fireEvent.keyDown(screen.getByRole('combobox', { name: '每页' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('option', { name: '20' }));
  expect(screen.getByText('A-24')).toBeTruthy();
  expect(screen.queryByText('A-44')).toBeNull();
});
