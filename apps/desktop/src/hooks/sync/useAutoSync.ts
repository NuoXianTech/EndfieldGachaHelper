/**
 * 主窗口自动同步调度：启用后首次同步、定时同步、本地数据变化后同步。
 * 由 MainLayout 挂载，内容页和托盘窗口不重复创建调度。
 */

import { useEffect, useRef, useState } from 'react';
import { AUTO_SYNC_INTERVAL } from './config';
import { useSyncConfig } from './useSyncConfig';
import { useSyncAuth } from './useSyncAuth';
import { subscribeStorageChange } from '../../lib/storage/events';

export function useAutoSync() {
  const { isLoggedIn, autoSync, user } = useSyncConfig();
  const { manualSync, loading } = useSyncAuth();
  const userId = user?.id;
  const syncInProgressRef = useRef(false);
  const [lastAutoSyncAt, setLastAutoSyncAt] = useState<string | null>(null);
  const [syncInProgress, setSyncInProgress] = useState(false);
  const latestSyncRef = useRef({ manualSync, loading });

  // 游标和 loading 会更新回调引用，但不应重置定时器或丢弃防抖事件。
  useEffect(() => {
    latestSyncRef.current = { manualSync, loading };
  }, [manualSync, loading]);

  useEffect(() => {
    if (!isLoggedIn || !autoSync) return;

    let disposed = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const doAutoSync = async () => {
      const current = latestSyncRef.current;
      if (disposed || syncInProgressRef.current || current.loading) return;

      syncInProgressRef.current = true;
      setSyncInProgress(true);
      try {
        const result = await current.manualSync();
        if (!disposed && result.success) {
          setLastAutoSyncAt(new Date().toISOString());
        }
      } catch (error) {
        console.error('[AutoSync] 同步出错:', error);
      } finally {
        syncInProgressRef.current = false;
        setSyncInProgress(false);
      }
    };

    // StrictMode 的 setup → cleanup → setup 会重新安排首次同步。
    // 关闭自动同步、退出登录或切换用户时，旧调度统一清理。
    const startupTimer = setTimeout(() => {
      void doAutoSync();
    }, 2000);
    const interval = setInterval(() => {
      void doAutoSync();
    }, AUTO_SYNC_INTERVAL);

    const unsubscribe = subscribeStorageChange((detail) => {
      if (detail?.reason === 'cloudSync') return;
      const keys = detail?.keys ?? [];
      if (!keys.includes('gachaRecords') && !keys.includes('weaponRecords')) return;

      if (debounceTimer !== null) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void doAutoSync();
      }, 3000);
    });

    return () => {
      disposed = true;
      clearTimeout(startupTimer);
      clearInterval(interval);
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      unsubscribe();
    };
  }, [isLoggedIn, autoSync, userId]);

  return {
    lastAutoSyncAt,
    syncInProgress,
  };
}
