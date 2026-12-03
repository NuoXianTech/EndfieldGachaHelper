/**
 * 同步认证操作 Hook
 * 处理登录、注册、登出、数据同步等操作
 */

import { useCallback, useState } from 'react';
import { DEFAULT_SYNC_CONFIG } from '@efgachahelper/shared';
import { syncApi, SyncApiError } from '../../lib/syncApi';
import { dbResetUploadAcknowledgements } from '../../lib/db';
import { syncAccountRecords } from './accountRecords';
import {
  getAccounts,
  parseAccountKey,
  getAccountRoleId,
  getAccountServerId,
  getAccountHgUid,
  notifyStorageChange,
} from '../../lib/storage';
import {
  saveSyncConfig,
  updateSyncConfig,
  getForceFullDownloadUids,
  clearForceFullDownload,
  ensureLocalAccountExists,
} from './config';
import { useSyncConfig } from './useSyncConfig';
import {
  clearDownloadCursors,
  downloadCursorKey,
  getDownloadCursor,
  saveDownloadCursors,
} from './downloadCursor';

/**
 * 同步认证操作 Hook
 */
export function useSyncAuth() {
  const { config, isLoggedIn } = useSyncConfig();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 清除错误
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // 发送验证码
  const sendCode = useCallback(
    async (email: string, type: 'register' | 'reset', turnstileToken?: string) => {
      setLoading(true);
      setError(null);
      try {
        await syncApi.sendCode({ email, type, ...(turnstileToken ? { turnstileToken } : {}) });
        return true;
      } catch (e) {
        const message = e instanceof SyncApiError ? e.message : '发送验证码失败';
        setError(message);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // 检查邮箱
  const checkEmail = useCallback(async (email: string) => {
    try {
      const result = await syncApi.checkEmail(email);
      return result.registered;
    } catch {
      return false;
    }
  }, []);

  // 注册
  const register = useCallback(
    async (email: string, password: string, code: string, turnstileToken?: string) => {
      setLoading(true);
      setError(null);
      try {
        const result = await syncApi.register({
          email,
          password,
          code,
          ...(turnstileToken ? { turnstileToken } : {}),
        });
        clearDownloadCursors();
        saveSyncConfig({
          user: result.user,
          accessToken: result.accessToken,
          refreshToken: result.refreshToken,
          autoSync: false,
          lastSyncAt: null,
          lastCheckedAt: null,
          syncError: null,
        });
        return true;
      } catch (e) {
        const message = e instanceof SyncApiError ? e.message : '注册失败';
        setError(message);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // 登录
  const login = useCallback(async (email: string, password: string, turnstileToken?: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await syncApi.login({
        email,
        password,
        ...(turnstileToken ? { turnstileToken } : {}),
      });
      clearDownloadCursors();
      saveSyncConfig({
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        autoSync: false,
        lastSyncAt: null,
        lastCheckedAt: null,
        syncError: null,
      });
      return true;
    } catch (e) {
      const message = e instanceof SyncApiError ? e.message : '登录失败';
      setError(message);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  // 重置密码
  const resetPassword = useCallback(
    async (email: string, code: string, newPassword: string, turnstileToken?: string) => {
      setLoading(true);
      setError(null);
      try {
        await syncApi.resetPassword({
          email,
          code,
          newPassword,
          ...(turnstileToken ? { turnstileToken } : {}),
        });
        return true;
      } catch (e) {
        const message = e instanceof SyncApiError ? e.message : '重置密码失败';
        setError(message);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // 登出
  const logout = useCallback(async () => {
    setLoading(true);
    try {
      if (config.refreshToken) {
        await syncApi.logout({ refreshToken: config.refreshToken });
      }
    } catch {
      // 忽略错误，直接清除本地状态
    } finally {
      clearDownloadCursors();
      saveSyncConfig(DEFAULT_SYNC_CONFIG);
      setLoading(false);
    }
  }, [config.refreshToken]);

  // 刷新 Token
  const refreshToken = useCallback(async () => {
    if (!config.refreshToken) return false;

    try {
      const result = await syncApi.refresh({ refreshToken: config.refreshToken });
      updateSyncConfig({
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        syncError: null,
      });
      return true;
    } catch {
      // Token 刷新失败，清除登录状态
      clearDownloadCursors();
      saveSyncConfig(DEFAULT_SYNC_CONFIG);
      return false;
    }
  }, [config.refreshToken]);

  // 切换自动同步
  const toggleAutoSync = useCallback((enabled: boolean) => {
    updateSyncConfig({ autoSync: enabled });
  }, []);

  // 更新同步时间
  const updateLastSyncAt = useCallback(() => {
    const now = new Date().toISOString();
    // 兼容旧调用：同时推进“检查时间”与“同步时间”
    updateSyncConfig({ lastSyncAt: now, lastCheckedAt: now });
  }, []);

  // 设置同步错误
  const setSyncError = useCallback((error: string | null) => {
    updateSyncConfig({ syncError: error });
  }, []);

  /**
   * 执行完整的数据同步（增量同步）
   * 1. 上传尚未由当前云账号确认的本地记录
   * 2. 从云端下载数据合并到本地
   */
  const manualSync = useCallback(async (): Promise<{
    success: boolean;
    uploaded: { characters: number; weapons: number };
    downloaded: { characters: number; weapons: number };
  }> => {
    if (!isLoggedIn || !config.accessToken || !config.user) {
      return {
        success: false,
        uploaded: { characters: 0, weapons: 0 },
        downloaded: { characters: 0, weapons: 0 },
      };
    }

    setLoading(true);
    setError(null);

    const result = {
      success: false,
      uploaded: { characters: 0, weapons: 0 },
      downloaded: { characters: 0, weapons: 0 },
    };

    // 记录同步开始时间，只有全部成功后才更新 lastSyncAt
    const syncStartTime = new Date().toISOString();
    // 仅旧库首次对账用原时间边界判断本地与云端同一条记录的优先级。
    const cursorIso = config.lastCheckedAt ?? config.lastSyncAt;
    const cursorTimestamp = cursorIso ? new Date(cursorIso).getTime() : 0;
    let anyNewUploadedToCloud = 0;
    let anyLocalRecordsAdded = 0;
    const cursors: Record<string, string> = {};
    const completedFullDownloads: string[] = [];

    try {
      // 获取本地所有账号
      const cloudStatus = await syncApi.getSyncStatus(config.accessToken);
      for (const account of cloudStatus.accounts) {
        await ensureLocalAccountExists(account.uid, account.region);
      }
      const localAccounts = await getAccounts();
      const forceFullDownloadUids = getForceFullDownloadUids();

      // 有本地数据，先上传后下载
      for (const account of localAccounts) {
        const uid = account.uid;
        const parsed = parseAccountKey(uid);
        const cloudUid = getAccountRoleId(account) ?? parsed?.roleId ?? uid;
        const baseServerId = getAccountServerId(account) ?? parsed?.serverId ?? 'default';
        const provider: 'hypergryph' | 'gryphline' =
          account.provider === 'gryphline' ? 'gryphline' : 'hypergryph';
        // 云端 key 仅支持 uid+region，这里将 provider 编码进 region，避免国服/国际服冲突
        const region =
          provider === 'gryphline' && baseServerId !== 'default'
            ? `gryphline@${baseServerId}`
            : baseServerId;
        const hgUid = getAccountHgUid(account) ?? undefined;

        const key = downloadCursorKey(config.user.id, uid);
        const synced = await syncAccountRecords({
          uid,
          cloudUid,
          region,
          ...(hgUid ? { hgUid } : {}),
          accessToken: config.accessToken,
          cloudUser: config.user.id,
          serverCursor: getDownloadCursor(key),
          forceFullDownload: forceFullDownloadUids.has(uid),
          legacyCutoff: cursorTimestamp,
        });
        result.uploaded.characters += synced.uploaded.characters;
        result.uploaded.weapons += synced.uploaded.weapons;
        result.downloaded.characters += synced.downloaded.characters;
        result.downloaded.weapons += synced.downloaded.weapons;
        anyNewUploadedToCloud += synced.uploaded.characters + synced.uploaded.weapons;
        anyLocalRecordsAdded += synced.downloaded.characters + synced.downloaded.weapons;
        cursors[key] = synced.serverCursor;
        // 若本轮已完成该 uid 的全量下载，则清理一次性标记
        if (forceFullDownloadUids.has(uid)) {
          completedFullDownloads.push(uid);
        }
      }

      saveDownloadCursors(cursors);
      completedFullDownloads.forEach(clearForceFullDownload);
      // 只有全部成功后才更新同步时间
      // lastCheckedAt 记录最近一次成功检查。
      // lastSyncAt：仅当本轮确实发生“数据变化”（新增上传到云端 或 新增下载到本地）才更新，用于 UI 展示
      updateSyncConfig({
        lastCheckedAt: syncStartTime,
        ...(anyNewUploadedToCloud > 0 || anyLocalRecordsAdded > 0
          ? { lastSyncAt: syncStartTime }
          : {}),
        syncError: null,
      });

      result.success = true;

      // 注意：不要在云同步内部派发 DATA_CHANGE_EVENT，否则会触发 useAutoSync 再次同步，形成循环。
      // 仅当“本地落库新增”时通知存储变化，用于刷新其他页面展示。
      if (anyLocalRecordsAdded > 0) {
        notifyStorageChange({ reason: 'cloudSync', keys: ['gachaRecords', 'weaponRecords'] });
      }

      return result;
    } catch (e) {
      const detail = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
      const message = detail ? `同步失败：${detail}` : '同步失败';
      console.error('[Sync] 同步失败:', e);
      setError(message);
      updateSyncConfig({ syncError: message });
      return result;
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, config.accessToken, config.lastSyncAt, config.lastCheckedAt, config.user]);

  /**
   * 删除所有云端数据
   * 危险操作：会永久删除当前账号的所有游戏账号和抽卡记录
   */
  const deleteAllCloudData = useCallback(async (): Promise<{
    deleted: boolean;
    accountsDeleted: number;
    recordsDeleted: number;
  }> => {
    if (!isLoggedIn || !config.accessToken) {
      return { deleted: false, accountsDeleted: 0, recordsDeleted: 0 };
    }

    setLoading(true);
    setError(null);
    try {
      const result = await syncApi.deleteAllCloudData(config.accessToken);
      // 删除成功后，清除本地的同步时间记录
      if (result.deleted) {
        if (config.user) await dbResetUploadAcknowledgements(config.user.id);
        clearDownloadCursors();
        updateSyncConfig({
          lastSyncAt: null,
          lastCheckedAt: null,
          syncError: null,
        });
      }
      return result;
    } catch (e) {
      const message = e instanceof SyncApiError ? e.message : '删除失败';
      setError(message);
      return { deleted: false, accountsDeleted: 0, recordsDeleted: 0 };
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, config.accessToken, config.user]);

  /**
   * 注销账号
   * 危险操作：会永久删除用户账号及其所有关联数据，然后自动退出登录
   */
  const deleteAccount = useCallback(async (): Promise<{
    deleted: boolean;
    gameAccountsDeleted: number;
    recordsDeleted: number;
  }> => {
    if (!isLoggedIn || !config.accessToken) {
      return { deleted: false, gameAccountsDeleted: 0, recordsDeleted: 0 };
    }

    setLoading(true);
    setError(null);
    try {
      const result = await syncApi.deleteAccount(config.accessToken);
      // 注销成功后，清除本地登录状态
      if (result.deleted) {
        clearDownloadCursors();
        saveSyncConfig(DEFAULT_SYNC_CONFIG);
      }
      return result;
    } catch (e) {
      const message = e instanceof SyncApiError ? e.message : '注销失败';
      setError(message);
      return { deleted: false, gameAccountsDeleted: 0, recordsDeleted: 0 };
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, config.accessToken]);

  return {
    loading,
    error,
    clearError,
    sendCode,
    checkEmail,
    register,
    login,
    resetPassword,
    logout,
    refreshToken,
    toggleAutoSync,
    updateLastSyncAt,
    setSyncError,
    manualSync,
    deleteAllCloudData,
    deleteAccount,
    isLoggedIn,
  };
}
