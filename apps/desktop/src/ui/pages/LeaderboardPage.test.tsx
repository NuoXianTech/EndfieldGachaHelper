import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AllLeaderboardsResponse, LeaderboardResponse } from '@efgachahelper/shared';
import { LeaderboardPage } from './LeaderboardPage';
import '../../i18n';

const fixture = vi.hoisted(() => ({
  data: null as AllLeaderboardsResponse | null,
  isLoggedIn: false,
  settings: { participate: true, hideUid: false },
  saving: false,
  updateSettings: vi.fn(),
}));
vi.mock('../../hooks/useSync', () => ({
  useSyncConfig: () => ({ isLoggedIn: fixture.isLoggedIn }),
}));
vi.mock('../../hooks/useLeaderboard', () => ({
  useLeaderboard: () => ({ data: fixture.data, loading: false, error: null, refresh: vi.fn() }),
  useLeaderboardSettings: () => ({
    settings: fixture.settings,
    loading: fixture.saving,
    updateSettings: fixture.updateSettings,
  }),
}));
beforeEach(() => {
  fixture.isLoggedIn = false;
  fixture.settings = { participate: true, hideUid: false };
  fixture.saving = false;
  fixture.updateSettings.mockResolvedValue(undefined);
});
afterEach(cleanup);

it('preserves switch values and disables privacy changes when participation is off or saving', () => {
  fixture.isLoggedIn = true;
  const view = render(<LeaderboardPage />);
  expect(screen.getByRole('switch', { name: '参与排行榜统计' }).getAttribute('aria-checked')).toBe(
    'true',
  );
  fireEvent.click(screen.getByRole('switch', { name: '隐藏 UID' }));
  expect(fixture.updateSettings).toHaveBeenCalledWith({ hideUid: true });
  fireEvent.click(screen.getByRole('switch', { name: '参与排行榜统计' }));
  expect(fixture.updateSettings).toHaveBeenCalledWith({ participate: false });
  fixture.settings = { participate: false, hideUid: true };
  view.rerender(<LeaderboardPage />);
  const privacySwitch = screen.getByRole('switch', { name: '隐藏 UID' });
  expect(privacySwitch.hasAttribute('disabled')).toBe(true);
  expect(privacySwitch.getAttribute('aria-checked')).toBe('true');
  fixture.saving = true;
  view.rerender(<LeaderboardPage />);
  expect(screen.getByRole('switch', { name: '参与排行榜统计' }).hasAttribute('disabled')).toBe(
    true,
  );
});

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
