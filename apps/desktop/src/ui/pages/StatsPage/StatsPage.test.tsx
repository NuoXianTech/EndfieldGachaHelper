import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import type { GachaRecord } from '../../../lib/storage';
import { StatsPage } from './StatsPage';

const fixture = vi.hoisted(() => ({
  uid: 'A',
  records: [] as GachaRecord[],
  weapons: [],
  load: vi.fn(),
}));
vi.mock('../../../hooks/useEndfield', () => ({
  useAccounts: () => ({
    activeUid: fixture.uid,
    activeAccount: { uid: fixture.uid, provider: 'hypergryph', serverId: '1' },
    loading: false,
  }),
  useGachaRecordsData: () => ({
    gachaRecords: fixture.records,
    weaponRecords: fixture.weapons,
    loading: false,
  }),
}));
vi.mock('../../../lib/poolCatalog', () => ({
  getPoolContext: () => ({ provider: 'hypergryph', serverId: '1' }),
  loadPoolConfig: fixture.load,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('../../lib/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }));
vi.mock('../../components', () => {
  const Container = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Card: Container,
    CardHeader: Container,
    CardContent: Container,
    Button: Container,
    CharacterAvatar: () => null,
    WeaponAvatar: () => null,
    HelpTooltip: () => null,
  };
});
vi.mock('./StatComponents', () => ({
  StatCard: () => null,
  RarityDistRow: () => null,
  PoolSummaryTile: () => null,
}));
afterEach(cleanup);

it('keeps the overview separate and opens the archive from banner details', async () => {
  fixture.uid = 'A';
  fixture.records = [
    {
      uid: 'A',
      poolId: 'special_first',
      poolName: 'First banner',
      charId: 'operator',
      charName: 'Operator',
      rarity: 6,
      isFree: false,
      isNew: false,
      gachaTs: '1000',
      seqId: '1',
      recordUid: 'A-special_first',
      fetchedAt: 0,
      category: 'character',
    },
  ];
  fixture.load.mockResolvedValue(null);
  await act(() => {
    render(
      <MemoryRouter initialEntries={['/stats']}>
        <Routes>
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/pools" element={<div>Banner archive page</div>} />
        </Routes>
      </MemoryRouter>,
    );
    return Promise.resolve();
  });
  expect(screen.getByRole('heading', { name: 'workspace.journey' })).toBeTruthy();
  expect(screen.queryByRole('group', { name: 'workspace.poolCategory' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: 'workspace.choosePool' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'workspace.poolDetails' }));
  expect(screen.getByText('Banner archive page')).toBeTruthy();
});
