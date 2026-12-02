import { useAsyncResource } from './useAsyncResource';
/**
 * Endfield API React Hooks
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import type {
  BindingAccount,
  EndFieldCharPoolType,
  GameAppInfo,
  GachaCategory,
} from '@efgachahelper/shared';
import { END_FIELD_CHAR_POOL_TYPES } from '@efgachahelper/shared';
import {
  grantAppToken,
  fetchBindingList,
  fetchU8TokenByUid,
  fetchAllGachaRecords,
  EndfieldRiskControlError,
  HttpError,
} from '../features/endfield/endfieldApi';
import { saveRerunCounts } from '../lib/rerunCounts';
import { tauriFetcher } from '../lib/tauriHttp';
import { resolveAccountAppToken } from '../features/endfield/endfieldCredentials';
import { loadPoolConfig, getPoolContext } from '../lib/poolCatalog';
import {
  saveAccountAppToken,
  getAccountProviderPreference,
  setAccountProviderPreference,
  addAccountsFromBinding,
  makeAccountKey,
  getAccounts,
  getAccountHgUid,
  getAccountServerId,
  addGachaRecords,
  addWeaponRecords,
  setActiveUid,
  getActiveUid,
  getGachaRecords,
  getWeaponRecords,
  notifyStorageChange,
  STORAGE_CHANGE_EVENT,
  type StoredAccount,
  type GachaRecord,
  type WeaponRecord,
} from '../lib/storage';
import {
  lockInteraction,
  unlockInteractionLock,
  updateInteractionLock,
} from './useInteractionLock';

export type SyncProgress = {
  status:
    | 'idle'
    | 'authenticating'
    | 'fetching_bindings'
    | 'fetching_records'
    | 'done'
    | 'cancelled'
    | 'error';
  /** 当前同步的类别 */
  category?: GachaCategory;
  /** 当前同步的卡池类型 */
  poolType?: string;
  /** 官方武器池 ID 对应的可读名称。 */
  poolNames?: Record<string, string>;
  poolIndex?: number;
  totalPools?: number;
  /** 角色记录数 */
  charRecordsFetched?: number;
  /** 武器记录数 */
  weaponRecordsFetched?: number;
  /** 总记录数 */
  recordsFetched?: number;
  error?: string;
  failedPools?: string[];
  missingRerunCounts?: GachaCategory[];
  unconfirmedCategories?: GachaCategory[];
};

const defaultOptions = { fetcher: tauriFetcher };

/**
 * 账号认证 Hook
 */
export function useAuth() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bindings, setBindings] = useState<BindingAccount[]>([]);
  const [endfieldApp, setEndfieldApp] = useState<GameAppInfo | null>(null);

  const authenticate = useCallback(
    async (
      token: string,
      provider: 'hypergryph' | 'gryphline' = getAccountProviderPreference(),
    ) => {
      setLoading(true);
      setError(null);

      try {
        // 1. 获取 app_token
        const appToken = await grantAppToken(token, { ...defaultOptions, provider });

        // 2. 获取绑定列表
        const bindingRes = await fetchBindingList(appToken, { ...defaultOptions, provider });

        if (bindingRes.status !== 0) {
          throw new Error(bindingRes.msg || '获取绑定列表失败');
        }

        // 3. 找到终末地的绑定
        const endfield = bindingRes.data?.list?.find((app) => app.appCode === 'endfield');

        if (!endfield || !endfield.bindingList?.length) {
          throw new Error('未找到终末地账号绑定，请先在游戏中绑定账号');
        }

        setEndfieldApp(endfield);
        setBindings(endfield.bindingList);

        // 4. 保存所有账号到本地（异步）
        for (const binding of endfield.bindingList) {
          await addAccountsFromBinding(binding, provider);
          saveAccountAppToken(provider, binding.uid, appToken);
        }
        setAccountProviderPreference(provider);

        // 5. 设置默认选中的账号
        const activeUid = getActiveUid();
        const allRoleKeys = endfield.bindingList.flatMap((b) =>
          (b.roles ?? []).map((r) => makeAccountKey(r.serverId, r.roleId, provider)),
        );
        const hasActive = !!activeUid && allRoleKeys.includes(activeUid);
        const firstKey = allRoleKeys[0];
        if (!hasActive && firstKey) {
          setActiveUid(firstKey);
        }

        return endfield.bindingList;
      } catch (err) {
        console.error('[useAuth] Authentication error:', err);
        let message = '认证失败';
        if (err instanceof Error) {
          // 处理常见错误
          if (err.message.includes('grantAppToken failed')) {
            message = 'Token 无效或已过期，请重新获取';
          } else if (err.message.includes('fetchBindingList failed')) {
            message = '无法获取绑定列表，请稍后重试';
          } else if (err.message.includes('网络请求')) {
            message = err.message;
          } else if (err.message.includes('Failed to fetch') || err.message.includes('fetch')) {
            message = '网络连接失败，请检查网络设置';
          } else {
            message = err.message;
          }
        }
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  return {
    loading,
    error,
    bindings,
    endfieldApp,
    authenticate,
    clearError: () => setError(null),
  };
}

/**
 * 从角色 poolId 中提取卡池类型
 * poolId 格式如: special_1_0_1, standard_1_0_1, beginner_1_0_1
 */
function getCharPoolTypeFromPoolId(poolId: string): EndFieldCharPoolType | null {
  const prefix = poolId.toLowerCase().split('_')[0];
  switch (prefix) {
    case 'special':
      return 'E_CharacterGachaPoolType_Special';
    case 'rerun':
      return 'E_CharacterGachaPoolType_Rerun';
    case 'joint':
    case 'extra':
      return 'E_CharacterGachaPoolType_Joint';
    case 'standard':
      return 'E_CharacterGachaPoolType_Standard';
    case 'beginner':
      return 'E_CharacterGachaPoolType_Beginner';
    default:
      return null;
  }
}

/**
 * 构建已存在角色记录的 seqId 集合（按卡池类型分组）
 */
async function buildExistingCharSeqIdsByPool(
  uid: string,
): Promise<Partial<Record<EndFieldCharPoolType, Set<string>>>> {
  const records = await getGachaRecords(uid);
  const result: Partial<Record<EndFieldCharPoolType, Set<string>>> = {};

  for (const record of records) {
    const poolType = getCharPoolTypeFromPoolId(record.poolId);
    if (poolType) {
      const set = (result[poolType] ??= new Set());
      set.add(record.seqId);
    }
  }

  return result;
}

/**
 * 构建已存在武器记录的 seqId 集合
 * 武器池不区分类型，返回所有已存在的 seqId
 */
async function buildExistingWeaponSeqIds(uid: string): Promise<Set<string>> {
  const records = await getWeaponRecords(uid);
  const result = new Set<string>();

  for (const record of records) {
    result.add(record.seqId);
  }

  return result;
}

/**
 * 官方类型列表返回前显示的预估卡池数量。
 */
const TOTAL_POOLS = END_FIELD_CHAR_POOL_TYPES.length + 1;

/**
 * 抽卡记录同步 Hook
 * 根据官方列表同步角色与武器卡池。
 * 支持增量同步：检测已存在的记录，避免重复拉取
 * 增加请求延迟防止触发 API 风控
 */
export function useGachaSync() {
  const [progress, setProgress] = useState<SyncProgress>({ status: 'idle' });
  const abortRef = useRef<AbortController | null>(null);

  const syncRecords = useCallback(async (uid: string): Promise<number> => {
    let charAdded = 0;
    let weaponAdded = 0;
    const historyVersionKey = `efgh.gachaHistoryVersion.${uid}`;
    if (abortRef.current && !abortRef.current.signal.aborted) {
      // 已在同步中：直接忽略重复触发，避免静默抛错
      return 0;
    }
    const controller = new AbortController();
    abortRef.current = controller;

    lockInteraction({
      titleKey: 'sync.lockTitle',
      title: '正在同步抽卡记录',
      cancelLabelKey: 'sync.cancelSync',
      cancelLabel: '取消同步',
      cancelling: false,
      onCancel: () => {
        updateInteractionLock({ cancelling: true });
        try {
          controller.abort();
        } catch {
          // ignore
        }
      },
    });

    try {
      const accounts = await getAccounts();
      const account = accounts.find((a) => a.uid === uid) ?? null;
      if (!account) throw new Error('未找到当前账号，请在账号管理中重新添加该账号的 Token');
      const provider: 'hypergryph' | 'gryphline' =
        account.provider === 'gryphline' ? 'gryphline' : 'hypergryph';
      const hgUid = getAccountHgUid(account);
      if (!hgUid) {
        throw new Error('该账号缺少绑定信息，请在账号管理中重新添加该账号的 Token');
      }

      // 获取账号的 serverId（国服默认 '1'，国际服为 '2' 或 '3'）
      const serverId = getAccountServerId(account);
      if (!serverId) {
        throw new Error('该账号缺少区服信息，请在账号管理中重新添加该账号的 Token');
      }

      const options = { ...defaultOptions, provider, serverId };

      // 1. 获取 u8_token
      setProgress({ status: 'authenticating' });
      const appToken = await resolveAccountAppToken(provider, hgUid, {
        ...options,
        signal: controller.signal,
      });
      const u8Token = await fetchU8TokenByUid(hgUid, appToken, {
        ...options,
        signal: controller.signal,
      });

      // 2. 构建已存在记录的 seqId 集合（用于增量同步）
      // 旧版可能在道具奖励处写入中断，已有的最新记录不代表历史完整。
      // 首次修复同步完整拉取一次；仅在全部卡池保存成功后启用增量停止。
      // v1 did not distinguish successful fallback reads from confirmed discovery.
      const historyComplete = localStorage.getItem(historyVersionKey) === '2';
      const existingCharSeqIdsByPool = historyComplete ? await buildExistingCharSeqIdsByPool(uid) : {};
      const existingWeaponSeqIds = historyComplete ? await buildExistingWeaponSeqIds(uid) : new Set<string>();

      // 3. 拉取所有卡池记录（角色 + 武器）
      setProgress({
        status: 'fetching_records',
        category: 'character',
        poolIndex: 0,
        totalPools: TOTAL_POOLS,
        recordsFetched: 0,
      });

      let fetchedCharacters = 0;
      let characterPoolCount: number = END_FIELD_CHAR_POOL_TYPES.length;
      let poolNames: Record<string, string> = {};
      const syncStartedAt = Date.now();
      const allRecords = await fetchAllGachaRecords(u8Token, {
        ...options,
        signal: controller.signal,
        // 分页请求延迟（防风控）
        minDelayMs: 800,
        maxDelayMs: 1500,
        // 卡池切换延迟（防风控）
        poolSwitchMinDelayMs: 1500,
        poolSwitchMaxDelayMs: 2500,
        // 类别切换延迟
        categorySwitchDelayMs: 2000,
        // 增量同步
        existingCharSeqIdsByPool,
        existingWeaponSeqIdsByPool: {
          E_WeaponGachaPoolType_All: existingWeaponSeqIds,
        },
        onPoolNames: names => { poolNames = { ...poolNames, ...names }; },
        // 进度回调
        onProgress: (category, poolType, poolIndex, totalPools, recordsFetched) => {
          if (category === 'character') {
            characterPoolCount = totalPools;
            fetchedCharacters = recordsFetched;
          }
          const currentPoolIndex =
            category === 'weapon' ? characterPoolCount + poolIndex : poolIndex;

          setProgress({
            status: 'fetching_records',
            category,
            poolType,
            poolNames,
            poolIndex: currentPoolIndex,
            totalPools: category === 'weapon' ? characterPoolCount + totalPools : totalPools + 1,
            charRecordsFetched: fetchedCharacters,
            weaponRecordsFetched: category === 'weapon' ? recordsFetched : weaponAdded,
            recordsFetched:
              category === 'character' ? recordsFetched : fetchedCharacters + recordsFetched,
          });
        },
      });

      // 写入中断时，下次必须补齐历史，不能在刚保存的最新记录处提前停止。
      localStorage.removeItem(historyVersionKey);

      // 4. 保存角色记录
      for (const records of Object.values(allRecords.character)) {
        if (records && records.length > 0) {
          const added = await addGachaRecords(uid, records);
          charAdded += added;
        }
      }

      // 5. 保存武器记录（武器池只有一个类型）
      const weaponRecords = allRecords.weapon['E_WeaponGachaPoolType_All'];
      if (weaponRecords && weaponRecords.length > 0) {
        const added = await addWeaponRecords(uid, weaponRecords);
        weaponAdded += added;
      }

      const missingRerunCounts: GachaCategory[] = [];
      for (const category of ['character', 'weapon'] as const) {
        const counts = allRecords.rerunCounts[category];
        if (counts === null) {
          missingRerunCounts.push(category);
          continue;
        }
        try {
          await saveRerunCounts(uid, category, counts, syncStartedAt);
        } catch {
          missingRerunCounts.push(category);
        }
      }
      // Include saved records so an earlier metadata failure is retried even when
      // incremental sync brings no new pulls (including records restored from cloud).
      const savedRecords = [...(await getGachaRecords(uid)), ...(await getWeaponRecords(uid))];
      const poolIds = new Set([
        ...allRecords.poolIds,
        ...savedRecords.map((record) => record.poolId),
      ]);
      for (const poolId of poolIds)
        await loadPoolConfig(poolId, getPoolContext(account), controller.signal);
      notifyStorageChange({ reason: 'poolMetadataUpdated', keys: ['rerunCounts'] });

      if (!allRecords.failedPools.length && !allRecords.unconfirmedCategories.length) {
        localStorage.setItem(historyVersionKey, '2');
      }
      const totalAdded = charAdded + weaponAdded;
      setProgress({
        status: 'done',
        failedPools: allRecords.failedPools,
        unconfirmedCategories: allRecords.unconfirmedCategories,
        missingRerunCounts,
        poolNames,
        charRecordsFetched: charAdded,
        weaponRecordsFetched: weaponAdded,
        recordsFetched: totalAdded,
      });
      return totalAdded;
    } catch (err) {
      console.error('[useGachaSync] Sync error:', err);
      const isAbort =
        (err instanceof Error && (err.name === 'AbortError' || err.message === 'Aborted')) ||
        controller.signal.aborted;
      if (isAbort) {
        setProgress({ status: 'cancelled' });
        throw err;
      }
      // Tauri 的 SQL/IPC 错误可能直接以字符串返回。
      let message = typeof err === 'string' && err.trim() ? err : '同步失败';
      if (err instanceof Error) {
        if (err instanceof EndfieldRiskControlError) {
          message =
            '官方接口请求过于频繁，已触发风控/请求超限。请稍后再试，并避免短时间内多次同步拉取数据，否则可能持续被限制。';
        } else if (err instanceof HttpError && err.message.includes('fetchU8TokenByUid failed')) {
          // u8_token 获取失败：更精确地区分 token 问题与服务端错误
          if (err.status === 401 || err.status === 403) {
            message = '账号凭证已失效，请重新添加 Token 后再同步';
          } else {
            message = `获取同步凭证失败（HTTP ${err.status}），请稍后再试`;
          }
        } else if (
          err.message.includes('网络请求失败') ||
          err.message.includes('Failed to fetch')
        ) {
          message = '网络连接失败，请检查网络设置';
        } else {
          message = err.message;
        }
      }
      setProgress({ status: 'error', error: message });
      throw err;
    } finally {
      abortRef.current = null;
      unlockInteractionLock();
    }
  }, []);

  const reset = useCallback(() => {
    setProgress({ status: 'idle' });
  }, []);

  return {
    progress,
    syncRecords,
    cancelSync: () => {
      const c = abortRef.current;
      if (!c || c.signal.aborted) return;
      updateInteractionLock({ cancelling: true });
      try {
        c.abort();
      } catch {
        // ignore
      }
    },
    reset,
  };
}

/**
 * 账号列表 Hook
 * 使用事件订阅 + version 触发重新加载
 */
export function useAccounts() {
  const [accounts, setAccounts] = useState<StoredAccount[]>([]);
  const [loading, setLoading] = useState(true);

  // 使用递增版本号触发刷新，避免 Date.now() 导致的重复渲染
  const [version, setVersion] = useState(0);

  // 订阅存储变更（同窗口自定义事件 + 跨窗口 storage 事件）
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handler = () => {
      setVersion((v) => v + 1);
    };

    window.addEventListener(STORAGE_CHANGE_EVENT, handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, handler);
      window.removeEventListener('storage', handler);
    };
  }, []);

  const activeUid =
    typeof window === 'undefined' ? null : (localStorage.getItem('efgh.activeUid') ?? '') || null;

  // 异步加载账号列表
  useEffect(() => {
    let mounted = true;

    const loadAccounts = async () => {
      try {
        const data = await getAccounts();
        if (mounted) {
          setAccounts(data);
          setLoading(false);
        }
      } catch (e) {
        console.error('[useAccounts] Failed to load accounts:', e);
        if (mounted) {
          setLoading(false);
        }
      }
    };

    void loadAccounts();

    return () => {
      mounted = false;
    };
  }, [version]); // 当存储变化时重新加载

  const refresh = useCallback(() => {
    // 主动触发一次通知，让所有订阅者重新从存储读取
    notifyStorageChange({ reason: 'manualRefresh' });
  }, []);

  const selectAccount = useCallback((uid: string) => {
    setActiveUid(uid);
  }, []);

  const activeAccount = accounts.find((a) => a.uid === activeUid) || null;

  return {
    accounts,
    activeUid,
    activeAccount,
    selectAccount,
    refresh,
    loading,
  };
}

/**
 * 抽卡记录数据 Hook
 * 异步加载指定账号的记录
 */
const EMPTY_GACHA_RECORDS: GachaRecord[] = [];
const EMPTY_WEAPON_RECORDS: WeaponRecord[] = [];

export function useGachaRecordsData(uid: string | null) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const handler = () => setVersion((value) => value + 1);
    window.addEventListener(STORAGE_CHANGE_EVENT, handler);
    return () => window.removeEventListener(STORAGE_CHANGE_EVENT, handler);
  }, []);
  const load = useCallback(async () => {
    const [gachaRecords, weaponRecords] = await Promise.all([
      getGachaRecords(uid!),
      getWeaponRecords(uid!),
    ]);
    return { gachaRecords, weaponRecords };
  }, [uid]);
  const resource = useAsyncResource(uid ? JSON.stringify([uid, version]) : null, load);
  return {
    gachaRecords: resource.data?.gachaRecords ?? EMPTY_GACHA_RECORDS,
    weaponRecords: resource.data?.weaponRecords ?? EMPTY_WEAPON_RECORDS,
    loading: resource.loading,
  };
}
