import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
vi.mock('./PoolCards', () => ({
  FiveStarSwitch: () => null,
  SharedSpecialPityCard: () => null,
  WeaponPoolCard: () => null,
  FixedPoolCard: () => null,
  PoolGroupCard: ({ group }: { group: { poolName: string } }) => (
    <div data-testid="pool-card">{group.poolName}</div>
  ),
}));

afterEach(cleanup);

it('selects one banner and resets the selection when the account changes', async () => {
  const record = (uid: string, poolId: string, poolName: string): GachaRecord => ({
    uid,
    poolId,
    poolName,
    charId: 'operator',
    charName: 'Operator',
    rarity: 6,
    isFree: false,
    isNew: false,
    gachaTs: '1000',
    seqId: '1',
    recordUid: `${uid}-${poolId}`,
    fetchedAt: 0,
    category: 'character',
  });
  fixture.uid = 'A';
  fixture.records = [
    record('A', 'special_first', 'First banner'),
    record('A', 'special_second', 'Second banner'),
  ];
  fixture.load.mockResolvedValue(null);
  const view = render(
    <MemoryRouter>
      <StatsPage />
    </MemoryRouter>,
  );
  const selector = await screen.findByRole('combobox', { name: 'workspace.choosePool' });
  fireEvent.keyDown(selector, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('option', { name: 'Second banner' }));
  expect(screen.getAllByTestId('pool-card')).toHaveLength(1);
  expect(screen.getByTestId('pool-card').textContent).toBe('Second banner');
  fixture.uid = 'B';
  fixture.records = [record('B', 'special_third', 'Third banner')];
  view.rerender(
    <MemoryRouter>
      <StatsPage />
    </MemoryRouter>,
  );
  expect((await screen.findByTestId('pool-card')).textContent).toBe('Third banner');
  expect(screen.getByRole('combobox', { name: 'workspace.choosePool' }).textContent).toBe(
    'workspace.allPools',
  );
});

it('hides previous-account pool data while loading and falls back from a removed tab', async () => {
  const record = (uid: string, poolId: string, poolName: string): GachaRecord => ({
    uid,
    poolId,
    poolName,
    charId: 'operator',
    charName: 'Operator',
    rarity: 6,
    isFree: false,
    isNew: false,
    gachaTs: '1000',
    seqId: '1',
    recordUid: uid,
    fetchedAt: 0,
    category: 'character',
  });
  fixture.uid = 'A';
  fixture.records = [record('A', 'rerun_chr_new', 'Previous account banner')];
  fixture.load.mockResolvedValue(null);
  const view = render(
    <MemoryRouter>
      <StatsPage />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: /stats.ui.poolTabs.other/ }));
  expect(screen.getByTestId('pool-card').textContent).toBe('Previous account banner');

  let finish!: (value: null) => void;
  fixture.load.mockReturnValue(
    new Promise<null>((resolve) => {
      finish = resolve;
    }),
  );
  fixture.uid = 'B';
  fixture.records = [record('B', 'special_new', 'Current account banner')];
  view.rerender(
    <MemoryRouter>
      <StatsPage />
    </MemoryRouter>,
  );
  expect(screen.queryByTestId('pool-card')).toBeNull();
  await act(() => {
    finish(null);
    return Promise.resolve();
  });
  expect((await screen.findByTestId('pool-card')).textContent).toBe('Current account banner');
  expect(screen.queryByRole('button', { name: /stats.ui.poolTabs.other/ })).toBeNull();
});
