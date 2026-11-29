import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { useUpdater } from '../useUpdater';
import { UpdateContext, type UpdateCheckSource } from './UpdateContext';

const STORAGE_KEY_LAST_CHECKED_AT = 'efgh.updater.lastCheckedAt';
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
type Props = { children: React.ReactNode; startupDelayMs?: number };

export function UpdateProvider({ children, startupDelayMs = 2500 }: Props) {
  const updater = useUpdater();
  const { status, updateInfo, error, errorStage, checkForUpdate: check } = updater;
  const [isPortable, setIsPortable] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_LAST_CHECKED_AT);
    const value = saved ? Number(saved) : NaN;
    return Number.isFinite(value) && value > 0 ? value : null;
  });
  const [started, setStarted] = useState(false);
  const [source, setSource] = useState<UpdateCheckSource>('manual');
  const [dismissedToast, setDismissedToast] = useState<string | null>(null);
  const [forceToast, setForceToast] = useState(false);
  const checking = useRef(false);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    void invoke<boolean>('is_portable')
      .then((value) => {
        if (!disposed) setIsPortable(value);
      })
      .catch(() => {
        if (!disposed) setIsPortable(true);
      });
    return () => {
      disposed = true;
    };
  }, []);

  const checkForUpdate = useCallback(
    async (nextSource: UpdateCheckSource = 'manual') => {
      if (checking.current || status === 'checking' || status === 'downloading') return;
      checking.current = true;
      setSource(nextSource);
      const time = Date.now();
      setLastCheckedAt(time);
      localStorage.setItem(STORAGE_KEY_LAST_CHECKED_AT, String(time));
      try {
        await check();
      } finally {
        checking.current = false;
      }
    },
    [check, status],
  );

  // Timer subscriptions stay stable while reading the latest updater state.
  const startCheck = useEffectEvent(() => {
    setStarted(true);
    void checkForUpdate('auto');
  });
  useEffect(() => {
    if (!isTauri()) return;
    const timer = setTimeout(() => startCheck(), startupDelayMs);
    return () => clearTimeout(timer);
  }, [startupDelayMs]);

  useEffect(() => {
    if (
      !isTauri() ||
      !started ||
      !lastCheckedAt ||
      status === 'checking' ||
      status === 'downloading'
    )
      return;
    const timer = setTimeout(
      () => {
        void checkForUpdate('auto');
      },
      Math.max(0, lastCheckedAt + TWELVE_HOURS_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [started, lastCheckedAt, status, checkForUpdate]);

  const hasUpdate = status === 'available' || status === 'downloading' || status === 'ready';
  const showError =
    status === 'error' &&
    (source === 'manual' || errorStage === 'download' || errorStage === 'restart');
  const toastKey = showError
    ? `error:${lastCheckedAt}:${errorStage}:${error}`
    : hasUpdate
      ? `${status === 'ready' ? 'ready' : 'available'}:${updateInfo?.version ?? ''}`
      : null;
  const toastOpen =
    (hasUpdate ||
      showError ||
      (forceToast && (status === 'checking' || status === 'not-available'))) &&
    (forceToast ||
      ((showError || source === 'auto' || status === 'ready') && dismissedToast !== toastKey));
  const setToastOpen = useCallback(
    (open: boolean) => {
      setForceToast(open);
      if (!open) setDismissedToast(toastKey);
    },
    [toastKey],
  );

  return (
    <UpdateContext.Provider
      value={{
        ...updater,
        isPortable,
        hasUpdate,
        lastCheckedAt,
        nextAutoCheckAt: lastCheckedAt ? lastCheckedAt + TWELVE_HOURS_MS : null,
        checkForUpdate,
        toastOpen,
        setToastOpen,
      }}
    >
      {children}
    </UpdateContext.Provider>
  );
}
export default UpdateProvider;
