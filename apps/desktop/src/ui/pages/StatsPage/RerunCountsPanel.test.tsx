import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import '../../../i18n';
import { readRerunCounts, type StoredRerunCount } from '../../../lib/rerunCounts';
import { RerunCountsPanel } from './RerunCountsPanel';

vi.mock('../../../lib/rerunCounts', () => ({ readRerunCounts: vi.fn() }));
afterEach(cleanup);

it('shows the official weapon count in pulls, preserves zero, and hides old totals immediately on account switch', async () => {
  const row = { poolId: 'fixture', poolName: '测试武器池', category: 'weapon' as const, totalPullCount: 30, fetchedAt: 1764600000000 };
  vi.mocked(readRerunCounts).mockResolvedValueOnce([row, { ...row, category: 'character', poolName: '测试角色池', totalPullCount: 0 }]);
  const view = render(<RerunCountsPanel uid="A" category="all" />);
  expect(await screen.findByText('30 抽')).toBeTruthy();
  expect(screen.getByText('0 抽')).toBeTruthy();
  view.rerender(<RerunCountsPanel uid="A" category="character" />);
  expect(screen.queryByText('30 抽')).toBeNull();
  let finish!: (rows: StoredRerunCount[]) => void;
  vi.mocked(readRerunCounts).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  view.rerender(<RerunCountsPanel uid="B" category="all" />);
  expect(screen.queryByText('0 抽')).toBeNull();
  await act(async () => { finish([{ ...row, totalPullCount: 10 }]); await Promise.resolve(); });
  expect(screen.getByText('10 抽')).toBeTruthy();
});
