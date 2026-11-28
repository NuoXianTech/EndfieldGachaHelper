import { useCallback } from 'react';
import { syncApi } from '../../lib/syncApi';
import { useSyncConfig } from './useSyncConfig';
import { useAsyncResource } from '../useAsyncResource';

export function useCloudSyncStatus() {
  const { config, isLoggedIn } = useSyncConfig();
  const token = isLoggedIn ? (config.accessToken ?? null) : null;
  const load = useCallback(() => syncApi.getSyncStatus(token!), [token]);
  const { data, ...resource } = useAsyncResource(token, load);
  return { status: data, ...resource };
}
