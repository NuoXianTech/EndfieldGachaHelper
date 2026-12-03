import { useEffect, useMemo, useState } from 'react';
import { useAccounts, useGachaRecordsData } from '../../../hooks/useEndfield';
import {
  charRecordToUnified,
  weaponRecordToUnified,
  getPoolTypePrefix,
  type UnifiedGachaRecord,
} from '../../../lib/storage';
import { getPoolContext } from '../../../lib/poolCatalog';
import { getTimestamp } from '../../../lib/dateUtils';
import {
  loadPoolConfig,
  calculateSharedPityStatus,
  aggregateWeaponRecordsToSessions,
  calculateWeaponPoolStatus,
} from '../../../lib/poolUtils';
import type { PoolGroupedData, WeaponPoolGroupStats } from './types';
import { groupRecordsByPool } from './utils';

const EMPTY_POOL_GROUPS: PoolGroupedData = {
  special: [],
  other: [],
  weapon: [],
  standard: [],
  beginner: [],
};

/** 数据统计与卡池档案共用的账号记录和卡池计算。 */
export function usePoolStatsData() {
  const { activeUid, activeAccount, loading: accountsLoading } = useAccounts();
  const { gachaRecords, weaponRecords, loading: recordsLoading } = useGachaRecordsData(activeUid);
  const { provider: poolProvider, serverId: poolServerId } = getPoolContext(activeAccount);

  // 将记录转换为统一格式
  const allRecords = useMemo(() => {
    const charUnified = gachaRecords
      .filter((record) => record.uid === activeUid)
      .map(charRecordToUnified);
    const weaponUnified = weaponRecords
      .filter((record) => record.uid === activeUid)
      .map(weaponRecordToUnified);
    const all = [...charUnified, ...weaponUnified];

    // 按时间和 seqId 排序（最新的在前）
    all.sort((a, b) => {
      const timeA = getTimestamp(a.gachaTs);
      const timeB = getTimestamp(b.gachaTs);
      if (timeA !== timeB) return timeB - timeA;

      const seqA = Number(a.seqId);
      const seqB = Number(b.seqId);
      if (Number.isFinite(seqA) && Number.isFinite(seqB)) {
        return seqB - seqA;
      }
      return 0;
    });

    return all;
  }, [gachaRecords, weaponRecords, activeUid]);

  // 特许寻访共享保底
  const specialSharedPityStatus = useMemo(() => {
    const sharedRecords = allRecords.filter(
      (r) => r.category === 'character' && getPoolTypePrefix(r.poolId) === 'special' && !r.isFree,
    );
    return calculateSharedPityStatus(sharedRecords);
  }, [allRecords]);

  // 按卡池类型分组的记录（异步加载）
  const [loadedPools, setLoadedPools] = useState<{
    records: UnifiedGachaRecord[];
    contextKey: string;
    data: PoolGroupedData;
  } | null>(null);
  const poolContextKey = JSON.stringify([activeUid, poolProvider, poolServerId]);
  const poolGroupedData =
    loadedPools?.records === allRecords && loadedPools.contextKey === poolContextKey
      ? loadedPools.data
      : EMPTY_POOL_GROUPS;
  useEffect(() => {
    let cancelled = false;
    const context = { provider: poolProvider, serverId: poolServerId, lang: 'zh-cn' };
    const loadPoolData = async () => {
      // 限定池（角色，poolId 前缀 special_*）
      const specialRecords = allRecords.filter(
        (r) => r.category === 'character' && getPoolTypePrefix(r.poolId) === 'special',
      );

      // 武器池
      const weaponPoolRecords = allRecords.filter((r) => r.category === 'weapon');

      // 常驻池
      const standardRecords = allRecords.filter(
        (r) => r.category === 'character' && getPoolTypePrefix(r.poolId) === 'standard',
      );

      // 新手池
      const beginnerRecords = allRecords.filter(
        (r) => r.category === 'character' && getPoolTypePrefix(r.poolId) === 'beginner',
      );

      const otherRecords = allRecords.filter(
        (r) =>
          r.category === 'character' &&
          !['special', 'standard', 'beginner'].includes(getPoolTypePrefix(r.poolId)),
      );
      const [special, other] = await Promise.all([
        groupRecordsByPool(specialRecords, context),
        groupRecordsByPool(otherRecords, context),
      ]);

      // 武器池分组
      const weaponGroups: Map<string, UnifiedGachaRecord[]> = new Map();
      for (const record of weaponPoolRecords) {
        const poolId = record.poolId;
        if (!weaponGroups.has(poolId)) {
          weaponGroups.set(poolId, []);
        }
        weaponGroups.get(poolId)!.push(record);
      }

      const weapon: WeaponPoolGroupStats[] = await Promise.all(
        [...weaponGroups].map(async ([poolId, poolRecords]) => {
          const poolConfig = await loadPoolConfig(poolId, context);
          const sessions = aggregateWeaponRecordsToSessions(poolRecords, poolConfig);
          const status = calculateWeaponPoolStatus(sessions, poolConfig);

          return {
            poolId,
            poolName: poolRecords[0]?.poolName || poolId,
            poolConfig,
            itemCount: poolRecords.length,
            sessions,
            status,
          };
        }),
      );

      // 按最新记录时间排序（有最新记录的排在前面）
      weapon.sort((a, b) => {
        const latestA = a.sessions.reduce((max, s) => Math.max(max, getTimestamp(s.gachaTs)), 0);
        const latestB = b.sessions.reduce((max, s) => Math.max(max, getTimestamp(s.gachaTs)), 0);
        return latestB - latestA;
      });

      if (cancelled) return;
      setLoadedPools({
        records: allRecords,
        contextKey: poolContextKey,
        data: {
          other,
          special,
          weapon,
          standard: standardRecords,
          beginner: beginnerRecords,
        },
      });
    };

    void loadPoolData();
    return () => {
      cancelled = true;
    };
  }, [allRecords, poolProvider, poolServerId, poolContextKey]);

  return {
    activeUid,
    activeAccount,
    allRecords,
    poolContextKey,
    poolGroupedData,
    specialSharedPityStatus,
    loading: accountsLoading || recordsLoading,
    poolsLoading: loadedPools?.records !== allRecords || loadedPools.contextKey !== poolContextKey,
  };
}
