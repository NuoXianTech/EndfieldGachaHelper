import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { UpdateProvider } from '../hooks/update';
import { PageLoading } from './components/PageLoading';
import { MainLayout } from './layouts/MainLayout';
import { StatsPage } from './pages/StatsPage';

const RecordsPage = lazy(() => import('./pages/RecordsPage'));
const PoolArchivePage = lazy(() => import('./pages/PoolArchivePage'));
const SyncPage = lazy(() => import('./pages/SyncPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const CloudSyncPage = lazy(() => import('./pages/CloudSyncPage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const TrayMenuPage = lazy(() =>
  import('./pages/TrayMenuPage').then((module) => ({ default: module.TrayMenuPage })),
);

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* 托盘菜单窗口 - 独立路由，不使用 MainLayout */}
        <Route
          path="/tray-menu"
          element={
            <Suspense fallback={<PageLoading />}>
              <TrayMenuPage />
            </Suspense>
          }
        />

        {/* 主应用路由 */}
        <Route
          element={
            <UpdateProvider>
              <MainLayout />
            </UpdateProvider>
          }
        >
          {/* 默认页：数据统计 */}
          <Route index element={<Navigate to="/stats" replace />} />
          <Route path="/records" element={<RecordsPage />} />
          <Route path="/sync" element={<SyncPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/pools" element={<PoolArchivePage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/cloud-sync" element={<CloudSyncPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/about" element={<AboutPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
