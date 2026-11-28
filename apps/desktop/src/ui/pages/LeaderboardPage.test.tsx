import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AllLeaderboardsResponse, LeaderboardResponse } from '@efgachahelper/shared';
import { LeaderboardPage } from './LeaderboardPage';
import '../../i18n';

const fixture = vi.hoisted(() => ({ data: null as AllLeaderboardsResponse | null }));
vi.mock('../../hooks/useSync', () => ({ useSyncConfig: () => ({ isLoggedIn: false }) }));
vi.mock('../../hooks/useLeaderboard', () => ({
  useLeaderboard: () => ({ data: fixture.data, loading: false, error: null, refresh: vi.fn() }),
  useLeaderboardSettings: () => ({ settings: null, loading: false, updateSettings: vi.fn() }),
}));
afterEach(cleanup);

it('keeps pagination hook order stable as a one-page leaderboard grows and shrinks', () => {
  const board = (count: number): LeaderboardResponse => ({
    type: 'total_pulls',
    updatedAt: null,
    totalCount: count,
    entries: Array.from({ length: count }, (_, index) => ({
      rank: index + 1,
      displayUid: `user-${index}`,
      region: 'test',
      value: 100 - index,
      uidHidden: false,
    })),
  });
  fixture.data = { totalPulls: board(1), sixStarCount: board(1), offBannerCount: board(1) };
  const view = render(<LeaderboardPage />);
  expect(screen.queryByRole('button', { name: '下一页' })).toBeNull();
  fixture.data = { ...fixture.data, totalPulls: board(21) };
  view.rerender(<LeaderboardPage />);
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  expect(screen.getByText('user-10')).toBeTruthy();
  fixture.data = { ...fixture.data, totalPulls: board(1) };
  view.rerender(<LeaderboardPage />);
  expect(screen.getByText('user-0')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '下一页' })).toBeNull();
});
