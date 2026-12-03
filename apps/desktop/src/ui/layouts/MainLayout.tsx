import { Suspense, useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  Moon,
  Sun,
  History,
  RefreshCw,
  BarChart3,
  Archive,
  Settings,
  UserPlus,
  ChevronRight,
  User,
  Cloud,
  CloudOff,
  AlertCircle,
  Loader2,
  Info,
  PanelLeftClose,
  PanelLeftOpen,
  Trophy,
  Database,
  Menu,
  X,
  ArrowDownToLine,
} from 'lucide-react';
import { setTheme, useTheme } from '../theme';
import { useAccounts } from '../../hooks/useEndfield';
import { useSyncConfig, useSyncHealth } from '../../hooks/useSync';
import { useAutoSync } from '../../hooks/sync/useAutoSync';
import { useTray } from '../../hooks/useTray';
import {
  TitleBar,
  CloseConfirmModal,
  PageTransition,
  UpdateToast,
  InteractionLockOverlay,
  Button,
} from '../components';
import { PageLoading } from '../components/PageLoading';
import { formatDistanceToNow } from '../../lib/dateUtils';
import { getSidebarCollapsed, parseAccountKey, setSidebarCollapsed } from '../../lib/storage';
import { useUpdate } from '../../hooks/update';
import { Select } from '../components/Select';

const navItems = [
  { path: '/stats', label: 'nav.stats', icon: BarChart3, hint: 'overviewHint' },
  { path: '/pools', label: 'nav.pools', icon: Archive, hint: 'poolsHint' },
  { path: '/records', label: 'nav.records', icon: History, hint: 'recordsHint' },
  { path: '/sync', label: 'nav.sync', icon: RefreshCw, hint: 'syncHint' },
  { path: '/leaderboard', label: 'nav.leaderboard', icon: Trophy, hint: 'leaderboardHint' },
  { path: '/account', label: 'nav.account', icon: UserPlus, hint: 'accountHint' },
  { path: '/cloud-sync', label: 'nav.cloudSync', icon: Cloud, hint: 'cloudSyncHint' },
  { path: '/settings', label: 'nav.settings', icon: Settings, hint: 'settingsHint' },
  { path: '/about', label: 'nav.about', icon: Info, hint: 'aboutHint' },
] as const;

export function MainLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const outlet = useOutlet();
  const { activeAccount, accounts = [], activeUid, selectAccount } = useAccounts();
  const { status, lastSyncAt } = useSyncConfig();
  const { hasUpdate } = useUpdate();
  useSyncHealth();
  useAutoSync();
  const [collapsed, setCollapsed] = useState(() => getSidebarCollapsed());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { showCloseConfirm, setShowCloseConfirm, handleCloseBehavior } = useTray();
  const current = navItems.find((item) => item.path === location.pathname) ?? navItems[0];
  const accountName =
    activeAccount?.roles[0]?.nickName ||
    activeAccount?.roleId ||
    (activeAccount
      ? parseAccountKey(activeAccount.uid)?.roleId || activeAccount.uid
      : t('account.addAccount'));
  const syncLabel =
    status === 'enabled'
      ? lastSyncAt
        ? t('syncStatus.lastSync', { time: formatDistanceToNow(lastSyncAt) })
        : t('syncStatus.enabled')
      : t(`syncStatus.${status === 'not_logged_in' ? 'notLoggedIn' : status}`);
  const SyncIcon =
    status === 'syncing'
      ? Loader2
      : status === 'error'
        ? AlertCircle
        : status === 'not_logged_in'
          ? CloudOff
          : Cloud;

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<{ path: string; replace?: boolean }>('efgh:navigate', (event) => {
      if (typeof event.payload?.path === 'string' && event.payload.path.startsWith('/')) {
        void navigate(event.payload.path, { replace: !!event.payload.replace });
      }
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((error: unknown) => console.error('[MainLayout] Navigation listener:', error));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [navigate]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [mobileNavOpen]);

  const sidebarText = collapsed ? 'sm:hidden' : 'sm:max-lg:hidden';
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg-0 text-[13px] text-fg-0">
      <a
        className="fixed left-4 top-1 z-[10000] -translate-y-20 bg-brand p-2.5 text-black focus:translate-y-0"
        href="#workspace-content"
      >
        {t('workspace.skip')}
      </a>
      <TitleBar />
      <CloseConfirmModal
        open={showCloseConfirm}
        onClose={() => setShowCloseConfirm(false)}
        onConfirm={(behavior, remember) => {
          void handleCloseBehavior(behavior, remember);
        }}
      />
      <div className="flex min-h-0 flex-1">
        {mobileNavOpen ? (
          <button
            className="fixed inset-0 z-70 bg-black/50 sm:hidden"
            aria-label={t('workspace.closeNav')}
            onClick={() => setMobileNavOpen(false)}
          />
        ) : null}
        <aside
          aria-label={t('common.sidebar')}
          className={`flex shrink-0 flex-col overflow-y-auto border-r border-white/5 bg-[#222] px-3 pb-3 pt-5 text-gray-100 [scrollbar-width:thin] [&_:focus-visible]:outline-brand max-sm:fixed max-sm:inset-y-0 max-sm:left-0 max-sm:z-80 max-sm:w-56 ${mobileNavOpen ? 'max-sm:visible max-sm:translate-x-0' : 'max-sm:invisible max-sm:-translate-x-full'} ${collapsed ? 'sm:w-19 sm:px-3' : 'sm:w-19 sm:px-3 lg:w-56'}`}
        >
          <NavLink
            to="/stats"
            className="mb-4 flex items-center gap-2.5 border-b border-white/15 px-1 pb-5"
            aria-label={t('app.title')}
            onClick={() => setMobileNavOpen(false)}
          >
            <img src="/icon.png" alt="" className="size-11 shrink-0 object-contain" />
            <span className={`min-w-0 ${sidebarText}`}>
              <strong className="block text-2xl font-black leading-tight tracking-tight">
                {t('workspace.brand')}
              </strong>
              <small className="mt-1.5 block text-xs text-gray-400">
                {t('workspace.subtitle')}
              </small>
            </span>
          </NavLink>
          <div className="mb-2 flex items-center justify-between px-2 text-xs text-gray-400">
            <span className={sidebarText}>{t('workspace.terminal')}</span>
            <button
              className="hidden size-7 place-items-center hover:bg-white/10 lg:grid"
              onClick={() => {
                setCollapsed(!collapsed);
                setSidebarCollapsed(!collapsed);
              }}
              aria-label={t(collapsed ? 'actions.expandSidebar' : 'actions.collapseSidebar')}
              title={t(collapsed ? 'actions.expandSidebar' : 'actions.collapseSidebar')}
            >
              {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          </div>
          <nav className="grid gap-1">
            {navItems.map(({ path, label, icon: Icon }) => (
              <div key={path}>
                {path === '/account' ? (
                  <div
                    className={`mb-3 mt-5 border-t border-white/10 px-3 pt-4 text-xs text-gray-400 ${sidebarText}`}
                  >
                    {t('workspace.management')}
                  </div>
                ) : null}
                <NavLink
                  to={path}
                  aria-label={t(label)}
                  title={t(label)}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    `relative flex min-h-11 items-center gap-3 rounded-sm px-3 py-2.5 text-sm before:absolute before:inset-y-1.5 before:left-1 before:w-0.5 [&>svg]:shrink-0 ${isActive ? "bg-[#ededed] bg-[url('/ui/contours.svg')] bg-center font-bold text-[#292929] before:bg-[#292929]" : 'text-gray-300 hover:bg-white/10 hover:text-white'}`
                  }
                >
                  <Icon size={20} strokeWidth={2.3} />
                  <span className={sidebarText}>{t(label)}</span>
                  {path === '/about' && hasUpdate ? (
                    <i
                      className="ml-auto size-1.5 bg-current"
                      aria-label={t('updater.badgeAria')}
                    />
                  ) : null}
                </NavLink>
              </div>
            ))}
          </nav>
          <div className="mt-auto pt-6">
            <div
              className={`border-t border-white/15 px-2 py-5 text-gray-400 [@media(max-height:850px)]:hidden ${sidebarText}`}
            >
              <Database size={20} strokeWidth={1.5} />
              <strong className="mt-3 block text-xs font-medium text-gray-300">
                {t('workspace.archive')}
              </strong>
              <p className="mt-2 text-[10px] leading-relaxed">{t('workspace.archiveHint')}</p>
            </div>
            <NavLink
              to="/account"
              className="flex items-center gap-2.5 border-t border-white/15 px-1 py-4"
              aria-label={t('workspace.account')}
              title={accountName}
              onClick={() => setMobileNavOpen(false)}
            >
              <span className="grid size-8 shrink-0 place-items-center border border-white/20 bg-white/10">
                {activeAccount ? accountName.charAt(0) : <User size={17} />}
              </span>
              <span className={`min-w-0 flex-1 ${sidebarText}`}>
                <strong className="block truncate text-xs font-medium">{accountName}</strong>
                <small className="mt-1 block truncate text-[10px] text-gray-400">
                  {activeAccount?.channelName || t('account.noAccountTip')}
                </small>
              </span>
            </NavLink>
            <NavLink
              to="/cloud-sync"
              className={`flex items-center gap-2 px-2 py-2 text-[10px] ${status === 'error' ? 'text-red-300' : 'text-gray-400'}`}
              title={syncLabel}
              aria-label={syncLabel}
              onClick={() => setMobileNavOpen(false)}
            >
              <SyncIcon
                size={15}
                className={`shrink-0 ${status === 'syncing' ? 'animate-spin' : ''}`}
              />
              <span className={`truncate ${sidebarText}`}>{syncLabel}</span>
            </NavLink>
          </div>
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">
          <header className="flex min-h-14 shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-[#222] px-4 py-2.5 text-gray-200 [&_:focus-visible]:outline-brand lg:px-7">
            <div className="flex items-center gap-3 whitespace-nowrap text-xs text-gray-400">
              <button
                className="grid size-7 place-items-center sm:hidden"
                aria-expanded={mobileNavOpen}
                aria-label={t(mobileNavOpen ? 'workspace.closeNav' : 'workspace.openNav')}
                onClick={() => setMobileNavOpen(!mobileNavOpen)}
              >
                {mobileNavOpen ? <X size={19} /> : <Menu size={19} />}
              </button>
              <span className="hidden sm:inline">{t('workspace.local')}</span>
              <ChevronRight size={13} className="hidden sm:block" />
              <strong className="font-medium text-gray-100">{t(current.label)}</strong>
            </div>
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex min-w-0 items-center gap-2 text-gray-200">
                {accounts.length ? (
                  <>
                    <User size={15} className="hidden sm:block" />
                    <Select
                      className="w-36 sm:w-60"
                      triggerClassName="border-white/20 bg-[#333] text-gray-100 hover:border-white/40 data-[state=open]:border-white/50 focus-visible:outline-brand"
                      size="sm"
                      aria-label={t('workspace.chooseAccount')}
                      placeholder={t('workspace.chooseAccount')}
                      value={activeUid ?? ''}
                      onValueChange={selectAccount}
                      options={accounts.map((account) => ({
                        value: account.uid,
                        label: `${account.roles[0]?.nickName || account.roleId || account.uid} / ${account.channelName}`,
                      }))}
                    />
                  </>
                ) : (
                  <NavLink className="inline-flex items-center gap-2 text-xs" to="/account">
                    <UserPlus size={15} />
                    <span>{t('account.addAccount')}</span>
                  </NavLink>
                )}
              </div>
              <button
                className="grid size-8 shrink-0 place-items-center rounded-sm text-gray-300 hover:bg-white/10 hover:text-white"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                aria-label={t('actions.toggleTheme')}
                title={t('actions.toggleTheme')}
              >
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
          </header>
          <PageTransition
            locationKey={`${location.pathname}${location.search}${location.hash}`}
            className="min-h-0 flex-1 overflow-auto scroll-pt-6 [scrollbar-gutter:stable]"
          >
            <div
              className="mx-auto max-w-[1600px] px-4 pt-5 focus:outline-none sm:px-6 lg:px-7 lg:pt-7"
              id="workspace-content"
              tabIndex={-1}
            >
              <div className="relative mb-6 overflow-hidden bg-[url('/ui/contours.svg')] bg-right-top bg-no-repeat pb-5">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-1 -top-5 select-none bg-[repeating-linear-gradient(120deg,var(--fg-2)_0_1px,transparent_1px_4px)] bg-clip-text font-display text-[100px] font-bold leading-none text-transparent opacity-10 max-sm:text-7xl"
                >
                  ENDFIELD
                </span>
                <div className="relative flex flex-wrap items-end justify-between gap-4 pb-5">
                  <div className="min-w-0">
                    <h1 className="mb-2 flex items-center gap-2 text-3xl font-black leading-tight tracking-tight lg:text-4xl">
                      <span aria-hidden="true" className="font-display font-normal text-fg-2">
                        [
                      </span>
                      {location.pathname === '/stats' ? t('workspace.overview') : t(current.label)}
                      <span aria-hidden="true" className="font-display font-normal text-fg-2">
                        ]
                      </span>
                    </h1>
                    <p className="text-[13px] leading-relaxed text-fg-1">
                      {t(`workspace.${current.hint}`)}
                    </p>
                  </div>
                  {['/stats', '/pools', '/records'].includes(location.pathname) ? (
                    <div className="flex shrink-0 gap-2.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="whitespace-nowrap max-sm:hidden"
                        icon={<ArrowDownToLine size={15} />}
                        onClick={() => {
                          void navigate('/settings#data-management');
                        }}
                      >
                        {t('workspace.transfer')}
                      </Button>
                      <Button
                        variant="accent"
                        size="sm"
                        className="whitespace-nowrap"
                        icon={<RefreshCw size={15} />}
                        onClick={() => {
                          void navigate('/sync');
                        }}
                      >
                        {t('workspace.fetch')}
                      </Button>
                    </div>
                  ) : null}
                </div>
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 flex h-1.5">
                  <span className="flex-1 bg-brand" />
                  <span className="w-9 bg-[#eb41c3] sm:w-14" />
                  <span className="w-6 bg-[#3edcbe] sm:w-9" />
                </div>
              </div>
              <Suspense fallback={<PageLoading />}>{outlet}</Suspense>
              <footer className="flex flex-wrap justify-between gap-3 py-6 text-[10px] text-fg-2">
                <span>Endfield Gacha Helper</span>
                <span>{t('app.subtitle')}</span>
              </footer>
            </div>
          </PageTransition>
        </main>
      </div>
      <UpdateToast />
      <InteractionLockOverlay />
    </div>
  );
}
export default MainLayout;
