import { useState, useCallback } from 'react';
import { leaderboardApi } from '../lib/leaderboardApi';
import { useSyncConfig } from './useSync';
import { useAsyncResource } from './useAsyncResource';
import type { UpdateLeaderboardSettingsRequest } from '@efgachahelper/shared';

export function useLeaderboard() {
  const { accessToken } = useSyncConfig();
  const load = useCallback(
    () => leaderboardApi.getAllLeaderboards(accessToken ?? undefined),
    [accessToken],
  );
  return useAsyncResource(accessToken ?? 'public', load);
}

export function useLeaderboardSettings() {
  const { accessToken, isLoggedIn } = useSyncConfig();
  const token = isLoggedIn ? (accessToken ?? null) : null;
  const load = useCallback(() => leaderboardApi.getSettings(token!), [token]);
  const resource = useAsyncResource(token, load);
  const { refresh } = resource;
  const [saving, setSaving] = useState(false);
  const updateSettings = useCallback(
    async (update: UpdateLeaderboardSettingsRequest) => {
      if (!token) return;
      setSaving(true);
      try {
        await leaderboardApi.updateSettings(token, update);
        await refresh();
      } finally {
        setSaving(false);
      }
    },
    [token, refresh],
  );
  return {
    settings: resource.data,
    loading: resource.loading || saving,
    fetchSettings: resource.refresh,
    updateSettings,
  };
}
