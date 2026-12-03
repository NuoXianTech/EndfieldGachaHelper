import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { formatDateShort } from '../../../lib/dateUtils';
import { SixStarJourney } from './DashboardPanels';
import type { TimelineEntry } from './timeline';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { name: string }) => options?.name ?? key,
  }),
}));
vi.mock('../../components', () => ({
  CharacterAvatar: () => null,
  WeaponAvatar: () => null,
}));

afterEach(cleanup);

function entry(id: number, gachaTs: string, pulls: number | null): TimelineEntry {
  return {
    record: {
      uid: 'A',
      recordUid: String(id),
      fetchedAt: 0,
      category: 'character',
      poolId: 'special_1',
      poolName: 'Featured',
      itemName: `Operator ${id}`,
      rarity: 6,
      isNew: false,
      isFree: pulls === null,
      gachaTs,
      seqId: String(id),
    },
    pulls,
  };
}

it('shares date labels while keeping each result at a distinct position on the line', () => {
  const morning = new Date(2026, 11, 2, 9);
  const afternoon = new Date(2026, 11, 2, 15);
  const evening = new Date(2026, 11, 2, 23, 59);
  const nextDay = new Date(2026, 11, 3, 0, 1);
  const entries = [
    entry(1, String(morning.getTime() / 1000), 20),
    entry(2, String(afternoon.getTime()), 20),
    entry(3, evening.toISOString(), null),
    entry(4, nextDay.toISOString(), 60),
  ];
  const { container } = render(
    <MemoryRouter>
      <SixStarJourney entries={entries} />
    </MemoryRouter>,
  );

  const dates = container.querySelectorAll('time');
  expect(Array.from(dates, (date) => date.getAttribute('aria-label'))).toEqual([
    formatDateShort(morning.getTime()),
    formatDateShort(nextDay.getTime()),
  ]);
  expect(dates[0]?.parentElement?.style.gridColumn).toBe('span 3');
  expect(dates[1]?.parentElement?.style.gridColumn).toBe('span 1');
  const journey = screen.getByRole('region', { name: 'workspace.journey' });
  expect(
    within(journey)
      .getAllByRole('link', { name: /^Operator / })
      .map((link) => link.getAttribute('aria-label')),
  ).toEqual(['Operator 1', 'Operator 2', 'Operator 3', 'Operator 4']);
  expect(within(journey).getAllByText('20')).toHaveLength(2);
  expect(within(journey).getByText('workspace.free')).toBeTruthy();
  expect(within(journey).getByRole('link', { name: 'Operator 2' }).getAttribute('href')).toBe(
    '/records?rarity=6&search=Operator%202',
  );

  const points = container
    .querySelector('polyline')!
    .getAttribute('points')!
    .split(' ')
    .map((point) => point.split(',').map(Number));
  const links = within(journey).getAllByRole('link', { name: /^Operator / });
  const xCoordinates = points.map(([x]) => x);
  expect(new Set(xCoordinates).size).toBe(4);
  expect(xCoordinates).toEqual([...xCoordinates].sort((a, b) => a! - b!));
  points.forEach(([x, y], i) => {
    expect(parseFloat(links[i]!.style.left) * 7).toBeCloseTo(x!);
    expect(parseFloat(links[i]!.style.top) * 2).toBeCloseTo(y!);
  });
  expect(points[0]?.[1]).toBe(points[1]?.[1]);
});

it('keeps the latest six results in order even when they all share one date', () => {
  const entries = Array.from({ length: 8 }, (_, i) =>
    entry(i, new Date(2026, 11, 2, i).toISOString(), i + 1),
  );
  const { container } = render(
    <MemoryRouter>
      <SixStarJourney entries={entries} />
    </MemoryRouter>,
  );
  expect(container.querySelectorAll('time')).toHaveLength(1);
  expect(
    within(screen.getByRole('region', { name: 'workspace.journey' }))
      .getAllByRole('link', { name: /^Operator / })
      .map((link) => link.getAttribute('aria-label')),
  ).toEqual(['Operator 2', 'Operator 3', 'Operator 4', 'Operator 5', 'Operator 6', 'Operator 7']);
  expect(screen.queryByRole('link', { name: 'Operator 1' })).toBeNull();
  expect(container.querySelector('time')?.parentElement?.style.gridColumn).toBe('span 6');
});

it('shows the empty state without a date column when there are no six-star results', () => {
  const { container } = render(
    <MemoryRouter>
      <SixStarJourney entries={[]} />
    </MemoryRouter>,
  );
  expect(screen.getByText('stats.no6Star')).toBeTruthy();
  expect(container.querySelector('time')).toBeNull();
});
