import { useCallback, useRef, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { checkGitHubRelease, type ReleaseInfo } from '../lib/githubReleases';

export type UpdateStatus = 'idle' | 'checking' | 'available' | 'not-available' | 'error';
export type UpdateInfo = ReleaseInfo;

export interface UseUpdaterReturn {
  status: UpdateStatus;
  updateInfo: UpdateInfo | null;
  error: string | null;
  checkForUpdate: () => Promise<void>;
}

/** Checks GitHub releases; downloading and installation happen outside the app. */
export function useUpdater(): UseUpdaterReturn {
  const [status, setStatus] = useState<UpdateStatus>('idle');
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const checking = useRef(false);

  const checkForUpdate = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    setStatus('checking');
    setError(null);
    setUpdateInfo(null);
    try {
      const version = isTauri() ? await getVersion() : __APP_VERSION__;
      const release = await checkGitHubRelease(version);
      setUpdateInfo(release);
      setStatus(release ? 'available' : 'not-available');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setStatus('error');
    } finally {
      checking.current = false;
    }
  }, []);

  return { status, updateInfo, error, checkForUpdate };
}

export default useUpdater;
