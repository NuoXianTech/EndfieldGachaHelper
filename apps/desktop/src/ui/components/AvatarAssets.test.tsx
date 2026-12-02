import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CharacterAvatar } from './CharacterAvatar';
import { WeaponAvatar } from './WeaponAvatar';
import { FreeSegmentDisplay, PoolGroupCard, WeaponPoolCard } from '../pages/StatsPage/PoolCards';
import { calculatePityStatus, calculateFreeSegmentStats, calculateWeaponPoolStatus, type PoolConfig } from '../../lib/poolUtils';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../lib/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }));
vi.mock('./index', async () => ({
  CharacterAvatar: (await import('./CharacterAvatar')).CharacterAvatar,
  WeaponAvatar: (await import('./WeaponAvatar')).WeaponAvatar,
  PityStatusPanel: () => null,
  HelpTooltip: () => null,
}));

afterEach(cleanup);

function characterGroup(poolId: string, poolConfig: PoolConfig | null = null) {
  return {
    poolId, poolName: 'Banner', poolConfig, records: [], segments: [], total: 0, currentPity: 0, sixStarCount: 0, fiveStarCount: 0, armoryQuota: 0,
    pityStatus: calculatePityStatus([], null), freeSegment: calculateFreeSegmentStats([], null),
  };
}

it.each([
  ['special_1_1_1', 'chr_0027_tangtang'],
  ['special_1_6_2', 'chr_0037_minghe'],
  ['special_1_7_1', 'chr_0040_sweetpie'],
])('renders the local banner portrait for %s when full metadata is missing', (poolId, itemId) => {
  const view = render(<PoolGroupCard group={characterGroup(poolId)} showFiveStars={false} defaultExpanded={false} />);
  const header = view.container.querySelector('button')!;
  expect(header.querySelector('img')?.getAttribute('src')).toBe(`/game/portraits/characters/${itemId}.png`);
  expect(header.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(header);
  expect(header.querySelector('img')?.getAttribute('src')).toBe(`/game/portraits/characters/${itemId}.png`);
});

it('renders all multi-UP header portraits and lets live IDs override the display fallback', () => {
  const view = render(<PoolGroupCard group={characterGroup('joint_1_2_2')} showFiveStars={false} />);
  expect(view.container.querySelector('button')?.querySelectorAll('img')).toHaveLength(4);
  // The header needs IDs only; a translated/empty name must not hide a valid portrait.
  const poolConfig: PoolConfig = { pool: { pool_gacha_type: 'char', pool_name: 'Live banner', up6_name: '', up6_image: '', up6_ids: ['chr_0037_minghe'], all: [] } };
  view.rerender(<PoolGroupCard group={characterGroup('joint_1_2_2', poolConfig)} showFiveStars={false} />);
  const images = view.container.querySelector('button')!.querySelectorAll('img');
  expect(images).toHaveLength(1);
  expect(images[0]?.getAttribute('src')).toBe('/game/portraits/characters/chr_0037_minghe.png');
});

it('renders an archived weapon banner portrait without full metadata', () => {
  const view = render(<WeaponPoolCard group={{
    poolId: 'weponbox_1_4_1', poolName: 'Archived weapon banner', poolConfig: null, itemCount: 0, sessions: [],
    status: calculateWeaponPoolStatus([], null),
  }} showFiveStars={false} />);
  expect(view.container.querySelector('button img')?.getAttribute('src')).toBe('/game/portraits/weapons/wpn_funnel_0016.png');
});

it('keeps unknown banner headers unknown instead of borrowing a pulled character', () => {
  const view = render(<PoolGroupCard group={characterGroup('special_unconfirmed')} showFiveStars={false} />);
  expect(view.container.querySelector('button img')).toBeNull();
});

it('retries the character image when changing to another item after a load failure', () => {
  const view = render(<CharacterAvatar charId="chr_missing" />);
  fireEvent.error(view.container.querySelector('img')!);
  expect(view.container.querySelector('img')).toBeNull();
  view.rerender(<CharacterAvatar charId="chr_0016_laevat" />);
  expect(view.container.querySelector('img')?.getAttribute('src')).toBe('/game/portraits/characters/chr_0016_laevat.png');
});

it('retries the weapon image when changing to another item after a load failure', () => {
  const view = render(<WeaponAvatar weaponId="wpn_missing" />);
  fireEvent.error(view.container.querySelector('img')!);
  view.rerender(<WeaponAvatar weaponId="wpn_sword_0025" />);
  expect(view.container.querySelector('img')?.getAttribute('src')).toBe('/game/portraits/weapons/wpn_sword_0025.png');
  fireEvent.load(view.container.querySelector('img')!);
  expect(view.container.querySelector('img')?.className).toContain('opacity-100');
});

it('shows a local portrait for a free pull even when pool metadata is unavailable', () => {
  const view = render(<FreeSegmentDisplay poolConfig={null} freeSegment={{
    hasFree: true, freeCount: 10, freeSixStarIsUp: false,
    freeSixStar: {
      uid: 'account', recordUid: 'free-1', fetchedAt: 0, category: 'character', poolId: 'special_new', poolName: 'New banner',
      rarity: 6, isNew: true, gachaTs: '1', seqId: '1', charId: 'chr_0037_minghe', itemName: 'Operator', isFree: true,
    },
  }} />);
  expect(view.container.querySelector('img')?.getAttribute('src')).toBe('/game/portraits/characters/chr_0037_minghe.png');
});
