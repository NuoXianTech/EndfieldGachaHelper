import { StrictMode, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';

const sync = vi.hoisted(() => ({
  manualSync: vi.fn<() => Promise<{ success: boolean }>>(),
}));
const updates = vi.hoisted(() => ({ render: vi.fn() }));

vi.mock('../hooks/sync/config', () => ({ AUTO_SYNC_INTERVAL: 300_000 }));
vi.mock('../hooks/sync/useSyncConfig', () => ({
  useSyncConfig: () => ({
    isLoggedIn: true,
    autoSync: true,
    status: 'enabled',
    lastSyncAt: null,
    syncError: null,
    user: { id: 'user-A', email: 'test@example.com' },
  }),
}));
vi.mock('../hooks/sync/useSyncAuth', () => ({
  useSyncAuth: () => ({ manualSync: sync.manualSync, loading: false }),
}));
vi.mock('../hooks/useSync', async () => ({
  ...(await import('../hooks/sync/useSyncConfig')),
  ...(await import('../hooks/sync/useSyncAuth')),
  ...(await import('../hooks/sync/useAutoSync')),
  useSyncHealth: () => ({ isHealthy: true, checking: false, checkHealth: vi.fn() }),
  useCloudSyncStatus: () => ({ status: null, refresh: vi.fn() }),
}));
vi.mock('../hooks/useEndfield', () => ({ useAccounts: () => ({ activeAccount: null }) }));
vi.mock('../hooks/useTray', () => ({ useTray: () => ({ showCloseConfirm: false }) }));
vi.mock('../hooks/update', () => ({
  UpdateProvider: ({ children }: { children: ReactNode }) => {
    updates.render();
    return children;
  },
  useUpdate: () => ({ hasUpdate: false }),
}));
vi.mock('../lib/storage', () => ({
  getSidebarCollapsed: () => false,
  setSidebarCollapsed: vi.fn(),
  parseAccountKey: vi.fn(),
}));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));
vi.mock('./theme', () => ({ useTheme: () => 'dark', setTheme: vi.fn() }));
vi.mock('./pages/StatsPage', () => ({ StatsPage: () => <div>Statistics content</div> }));
vi.mock('./pages/PoolArchivePage', () => ({ default: () => <div>Banner archive content</div> }));
vi.mock('./pages/TrayMenuPage', () => ({ TrayMenuPage: () => <div>Tray menu content</div> }));
vi.mock('./components', () => {
  const Container = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Card: Container,
    CardHeader: Container,
    CardContent: Container,
    Badge: Container,
    Button: Container,
    PageTransition: Container,
    TitleBar: () => <div>Window title bar</div>,
    ParticleBackground: () => null,
    CloseConfirmModal: () => null,
    UpdateToast: () => null,
    InteractionLockOverlay: () => null,
    ConfirmDialog: () => null,
    SyncAuthModal: () => null,
  };
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

// Resolve Vite's dynamic import while React's Suspense is mounted; timers remain fake.
async function settleRoute() {
  await act(async () => {
    await vi.dynamicImportSettled();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  sync.manualSync.mockReset().mockResolvedValue({ success: true });
  window.history.replaceState(null, '', '/stats');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('keeps one automatic scheduler while navigating into and out of cloud sync', async () => {
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  expect(screen.getByText('Statistics content')).toBeTruthy();
  expect(updates.render).toHaveBeenCalled();
  const statsLink = screen.getByRole('link', { name: 'nav.stats' });
  const archiveLink = screen.getByRole('link', { name: 'nav.pools' });
  expect(statsLink.parentElement?.nextElementSibling?.contains(archiveLink)).toBe(true);
  await advance(2000);
  expect(sync.manualSync).toHaveBeenCalledTimes(1);

  fireEvent.click(archiveLink);
  await settleRoute();
  expect(screen.getByText('Banner archive content')).toBeTruthy();
  expect(screen.queryByText('Statistics content')).toBeNull();
  expect(archiveLink.getAttribute('aria-current')).toBe('page');

  fireEvent.click(screen.getByRole('link', { name: 'nav.cloudSync' }));
  await settleRoute();
  expect(screen.getByText('同步账号')).toBeTruthy();
  expect(screen.getByText('Window title bar')).toBeTruthy();
  await advance(2000);
  expect(sync.manualSync).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('link', { name: 'nav.stats' }));
  expect(screen.getByText('Statistics content')).toBeTruthy();
  await advance(296_000);
  expect(sync.manualSync).toHaveBeenCalledTimes(2);
});

it('does not start sync or update checking in the standalone tray route', async () => {
  window.history.replaceState(null, '', '/tray-menu');
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  await settleRoute();
  expect(screen.getByText('Tray menu content')).toBeTruthy();
  await advance(600_000);
  expect(sync.manualSync).not.toHaveBeenCalled();
  expect(updates.render).not.toHaveBeenCalled();
});
