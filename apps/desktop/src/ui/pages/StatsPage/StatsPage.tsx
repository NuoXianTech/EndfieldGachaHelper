/**
 * 统计页面
 * 支持角色和武器统计，包含四种卡池类型的标签卡切换
 */

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, Star, Hash, Sparkles, User, Sword, Loader2 } from 'lucide-react';
import { Card, CardHeader, CardContent, HelpTooltip } from '../../components';
import { useAccounts, useGachaRecordsData } from '../../../hooks/useEndfield';
import {
  charRecordToUnified,
  weaponRecordToUnified,
  calculateUnifiedStats,
  getPoolTypePrefix,
  type UnifiedGachaRecord,
} from '../../../lib/storage';
import { getPoolContext } from '../../../lib/poolCatalog';
import { getTimestamp } from '../../../lib/dateUtils';
import type { GachaCategory } from '@efgachahelper/shared';
import { usePrefersReducedMotion } from '../../lib/usePrefersReducedMotion';
import {
  loadPoolConfig,
  isUpCharacter,
  isUpItem,
  calculateSharedPityStatus,
  aggregateWeaponRecordsToSessions,
  calculateWeaponPoolStatus,
} from '../../../lib/poolUtils';

// 导入类型
import type { PoolTab, PoolGroupedData, WeaponPoolGroupStats, PoolSummaries } from './types';
import { POOL_TAB_LABEL_KEYS } from './types';

// 导入工具函数
import {
  getRarityCounts,
  formatMaybeNumber,
  groupRecordsByPool,
  calculateFeaturedPullAverage,
} from './utils';

// 导入池卡片组件
import {
  FiveStarSwitch,
  SharedSpecialPityCard,
  WeaponPoolCard,
  PoolGroupCard,
  FixedPoolCard,
} from './PoolCards';

// 导入统计组件
import { StatCard, PoolSummaryTile } from './StatComponents';
import {
  ArchiveEmpty,
  PitySpotlight,
  SixStarJourney,
  RarityDistribution,
  RecentRecords,
} from './DashboardPanels';
import { buildSixStarTimeline } from './timeline';

/** 每抽消耗常量 */
const CRYSTAL_PER_CHARACTER_PULL = 500;
const ARMORY_QUOTA_PER_WEAPON_SESSION = 1980;
const EMPTY_POOL_GROUPS: PoolGroupedData = {
  special: [],
  other: [],
  weapon: [],
  standard: [],
  beginner: [],
};

export function StatsPage() {
  const { t, i18n } = useTranslation();
  const { activeUid, activeAccount, loading: accountsLoading } = useAccounts();
  const { gachaRecords, weaponRecords, loading: recordsLoading } = useGachaRecordsData(activeUid);
  const prefersReducedMotion = usePrefersReducedMotion();
  const { provider: poolProvider, serverId: poolServerId } = getPoolContext(activeAccount);

  // 类别筛选
  const [categoryFilter, setCategoryFilter] = useState<GachaCategory | 'all'>('all');

  // 卡池标签
  const [tabSelection, setTabSelection] = useState<{ selected: PoolTab; direction: number }>({
    selected: 'special',
    direction: 1,
  });
  const [showFiveStars, setShowFiveStars] = useState(false);
  const [poolSelection, setPoolSelection] = useState({
    context: '',
    tab: 'special' as PoolTab,
    id: 'all',
  });
  const tabs: readonly PoolTab[] = useMemo(
    () => ['special', 'other', 'weapon', 'standard', 'beginner'] as const,
    [],
  );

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

  // 根据类别筛选记录
  const records = useMemo(() => {
    if (categoryFilter === 'all') return allRecords;
    return allRecords.filter((r) => r.category === categoryFilter);
  }, [allRecords, categoryFilter]);

  // 计算统计
  const stats = useMemo(() => calculateUnifiedStats(records), [records]);

  // 顶部面板：累计消耗
  const characterCrystalConsumedAll = useMemo(() => {
    const nonFreeCharPulls = allRecords.filter(
      (r) => r.category === 'character' && !r.isFree,
    ).length;
    return nonFreeCharPulls * CRYSTAL_PER_CHARACTER_PULL;
  }, [allRecords]);

  const weaponSessionsAll = useMemo(() => {
    const weaponRecs = allRecords.filter((r) => r.category === 'weapon' && !r.isFree);
    const groups: Map<string, UnifiedGachaRecord[]> = new Map();
    for (const r of weaponRecs) {
      if (!groups.has(r.poolId)) groups.set(r.poolId, []);
      groups.get(r.poolId)!.push(r);
    }
    let totalSessions = 0;
    for (const [, poolRecords] of groups) {
      totalSessions += aggregateWeaponRecordsToSessions(poolRecords, null).length;
    }
    return totalSessions;
  }, [allRecords]);

  const weaponQuotaConsumedAll = useMemo(
    () => weaponSessionsAll * ARMORY_QUOTA_PER_WEAPON_SESSION,
    [weaponSessionsAll],
  );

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
  const activePoolTab =
    tabSelection.selected === 'other' && !poolGroupedData.other.length
      ? 'special'
      : tabSelection.selected;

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

  const timeline = useMemo(() => buildSixStarTimeline(records), [records]);
  const completedIntervals = timeline.filter((entry) => entry.pulls !== null);
  const averageInterval = completedIntervals.length
    ? (
        completedIntervals.reduce((total, entry) => total + (entry.pulls ?? 0), 0) /
        completedIntervals.length
      ).toFixed(1)
    : '—';
  const selectedGroups =
    activePoolTab === 'special'
      ? poolGroupedData.special
      : activePoolTab === 'other'
        ? poolGroupedData.other
        : activePoolTab === 'weapon'
          ? poolGroupedData.weapon
          : [];
  const selectedPoolId =
    poolSelection.context === poolContextKey &&
    poolSelection.tab === activePoolTab &&
    selectedGroups.some((group) => group.poolId === poolSelection.id)
      ? poolSelection.id
      : 'all';

  // 顶部：限定/武器/常驻三列汇总
  const poolSummaries: PoolSummaries = useMemo(() => {
    const specialPoolConfigs = new Map<
      string,
      ReturnType<typeof loadPoolConfig> extends Promise<infer T> ? T : never
    >();
    for (const g of poolGroupedData.special) {
      specialPoolConfigs.set(g.poolId, g.poolConfig);
    }

    const specialRecordsAll = allRecords.filter(
      (r) => r.category === 'character' && getPoolTypePrefix(r.poolId) === 'special',
    );
    const weaponRecordsAll = allRecords.filter((r) => r.category === 'weapon');
    const standardRecordsAll = allRecords.filter(
      (r) => r.category === 'character' && getPoolTypePrefix(r.poolId) === 'standard',
    );

    const specialCounts = getRarityCounts(specialRecordsAll);
    const weaponCounts = getRarityCounts(weaponRecordsAll);
    const standardCounts = getRarityCounts(standardRecordsAll);

    const specialSix = specialCounts[6];
    const weaponSix = weaponCounts[6];
    const standardSix = standardCounts[6];

    const computeSpecialUpOff = () => {
      let up = 0;
      let off = 0;
      for (const r of specialRecordsAll) {
        if (r.rarity !== 6) continue;
        const cfg = specialPoolConfigs.get(r.poolId) ?? null;
        if (!cfg?.pool.up6_ids.length) continue;
        const isUp = isUpCharacter(r.itemName, cfg, r.charId);
        if (isUp) up += 1;
        else off += 1;
      }
      return { up, off };
    };

    const computeSpecialUpAvg = () => {
      return calculateFeaturedPullAverage(specialRecordsAll, specialPoolConfigs);
    };

    const computeWeaponUpOff = () => {
      let up = 0;
      let off = 0;
      for (const g of poolGroupedData.weapon) {
        if (!g.poolConfig?.pool.up6_ids.length) continue;
        for (const s of g.sessions) {
          for (const r of s.sixStars) {
            if (isUpItem(r.itemName, g.poolConfig, r.weaponId)) up += 1;
            else off += 1;
          }
        }
      }
      return { up, off };
    };

    const computeWeaponUpAvg = () => {
      const segments: number[] = [];
      for (const g of poolGroupedData.weapon) {
        if (!g.poolConfig?.pool.up6_ids.length) continue;
        let pulls = 0;
        for (const s of g.sessions) {
          for (const r of s.records) {
            if (r.isFree) continue;
            pulls += 1;
            if (r.rarity === 6 && isUpItem(r.itemName, g.poolConfig, r.weaponId)) {
              segments.push(pulls);
              pulls = 0;
            }
          }
        }
      }
      if (segments.length === 0) return null;
      return segments.reduce((a, b) => a + b, 0) / segments.length;
    };

    const { up: specialUp, off: specialOff } = computeSpecialUpOff();
    const { up: weaponUp, off: weaponOff } = computeWeaponUpOff();

    const specialUpAvg = computeSpecialUpAvg();
    const weaponUpAvg = computeWeaponUpAvg();
    const standardSixAvg = standardSix > 0 ? standardRecordsAll.length / standardSix : null;

    return {
      special: {
        total: specialRecordsAll.length,
        six: specialSix,
        up: specialUp,
        off: specialOff,
        upAvg: specialUpAvg,
        counts: specialCounts,
      },
      weapon: {
        total: weaponRecordsAll.length,
        six: weaponSix,
        up: weaponUp,
        off: weaponOff,
        upAvg: weaponUpAvg,
        counts: weaponCounts,
      },
      standard: {
        total: standardRecordsAll.length,
        six: standardSix,
        sixAvg: standardSixAvg,
        counts: standardCounts,
      },
    };
  }, [allRecords, poolGroupedData.special, poolGroupedData.weapon]);

  // 加载状态
  if (accountsLoading || recordsLoading) {
    return (
      <Card>
        <CardContent>
          <div className="text-center py-12">
            <Loader2 size={48} className="mx-auto mb-4 text-brand-ink animate-spin" />
            <h3 className="text-lg font-semibold mb-2">{t('common.loading')}</h3>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!activeAccount) return <ArchiveEmpty hasAccount={false} />;
  if (allRecords.length === 0) return <ArchiveEmpty hasAccount />;

  // 计算概率
  const rate6 = stats.total > 0 ? (((stats.byRarity[6] || 0) / stats.total) * 100).toFixed(2) : '0';
  const rate5 = stats.total > 0 ? (((stats.byRarity[5] || 0) / stats.total) * 100).toFixed(2) : '0';

  // 获取各标签的记录数
  const getTabCount = (tab: PoolTab): number => {
    switch (tab) {
      case 'other':
        return poolGroupedData.other.reduce((sum, group) => sum + group.total, 0);
      case 'special':
        return poolGroupedData.special.reduce((sum, g) => sum + g.total, 0);
      case 'weapon':
        return poolGroupedData.weapon.reduce((sum, g) => sum + g.status.totalSessions, 0);
      case 'standard':
        return poolGroupedData.standard.length;
      case 'beginner':
        return poolGroupedData.beginner.length;
    }
  };

  return (
    <div className="grid gap-5 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          className="flex gap-1 rounded-md bg-bg-2 p-1 max-sm:w-full"
          role="group"
          aria-label={t('stats.filterBy')}
        >
          {(['all', 'character', 'weapon'] as const).map((category) => (
            <button
              key={category}
              className="flex items-center gap-2 rounded-sm border-l-3 border-transparent px-5 py-2 text-sm text-fg-1 hover:bg-bg-3 aria-pressed:border-fg-0 aria-pressed:bg-bg-1 aria-pressed:font-bold aria-pressed:text-fg-0 max-sm:flex-1 max-sm:justify-center max-sm:px-2.5"
              aria-pressed={categoryFilter === category}
              onClick={() => setCategoryFilter(category)}
            >
              {category === 'all' ? (
                <BarChart3 size={16} />
              ) : category === 'character' ? (
                <User size={16} />
              ) : (
                <Sword size={16} />
              )}
              {t(
                category === 'all'
                  ? 'stats.allCategories'
                  : category === 'character'
                    ? 'stats.characterCategory'
                    : 'stats.weaponCategory',
              )}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-fg-1 [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1.5 [&>span]:tabular-nums [&>span:first-child]:text-fg-2 [&_img]:size-5 [&_img]:object-contain">
          <span>{t('stats.ui.cumulativeConsume')}</span>
          {categoryFilter !== 'weapon' ? (
            <span>
              <img src="/efimg/gameEntryId=926.png" alt={t('stats.ui.originium')} />
              {characterCrystalConsumedAll.toLocaleString(i18n.language)}
            </span>
          ) : null}
          {categoryFilter !== 'character' ? (
            <span>
              <img src="/efimg/gameEntryId=930.png" alt={t('stats.ui.armoryQuota')} />
              {weaponQuotaConsumedAll.toLocaleString(i18n.language)}
            </span>
          ) : null}
          <HelpTooltip text={t('stats.ui.calcMayDifferHint')} />
        </div>
      </div>
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-bg-1 md:grid-cols-4">
        <StatCard
          icon={<Hash size={18} />}
          iconBg=""
          iconColor=""
          value={stats.total}
          label={t('stats.totalPulls')}
          subValue={t('workspace.total')}
        />
        <StatCard
          icon={<Star size={18} />}
          iconBg=""
          iconColor="text-orange-500"
          value={stats.byRarity[6] || 0}
          label={t('stats.total6Star')}
          subValue={`${t('workspace.sixRate')} ${rate6}%`}
        />
        <StatCard
          icon={<BarChart3 size={18} />}
          iconBg=""
          iconColor=""
          value={averageInterval}
          label={t('workspace.average')}
          subValue={t('workspace.averageHint')}
        />
        <StatCard
          icon={<Sparkles size={18} />}
          iconBg=""
          iconColor=""
          value={stats.byRarity[5] || 0}
          label={t('stats.total5Star')}
          subValue={`${rate5}%`}
        />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px] 2xl:grid-cols-[minmax(0,1fr)_320px]">
        <SixStarJourney entries={timeline} />
        <PitySpotlight
          count={specialSharedPityStatus.pityTo6Star}
          onDetails={() => {
            setTabSelection({ selected: 'special', direction: 1 });
            document.getElementById('pool-archive')?.scrollIntoView({
              behavior: prefersReducedMotion ? 'instant' : 'smooth',
              block: 'start',
            });
          }}
        />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px] 2xl:grid-cols-[minmax(0,1fr)_320px]">
        <RecentRecords records={records} />
        <RarityDistribution records={records} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <PoolSummaryTile
          title={t('stats.ui.poolTabs.special')}
          subtitle={t('stats.ui.poolSummary.subtitle', { count: poolSummaries.special.total })}
          metricLeft={t('stats.ui.poolSummary.metricSpecialLeft', {
            six: poolSummaries.special.six,
            off: poolSummaries.special.off,
          })}
          metricRight={t('stats.ui.poolSummary.metricSpecialRight', {
            avg: formatMaybeNumber(poolSummaries.special.upAvg),
          })}
          counts={poolSummaries.special.counts}
          prefersReducedMotion={prefersReducedMotion}
          accentClassName="text-fg-0"
        />
        <PoolSummaryTile
          title={t('stats.ui.poolTabs.weapon')}
          subtitle={t('stats.ui.poolSummary.subtitle', { count: poolSummaries.weapon.total })}
          metricLeft={t('stats.ui.poolSummary.metricWeaponLeft', {
            six: poolSummaries.weapon.six,
            off: poolSummaries.weapon.off,
          })}
          metricRight={t('stats.ui.poolSummary.metricWeaponRight', {
            avg: formatMaybeNumber(poolSummaries.weapon.upAvg),
          })}
          counts={poolSummaries.weapon.counts}
          prefersReducedMotion={prefersReducedMotion}
          accentClassName="text-fg-0"
        />
        <PoolSummaryTile
          title={t('stats.ui.poolTabs.standard')}
          subtitle={t('stats.ui.poolSummary.subtitle', { count: poolSummaries.standard.total })}
          metricLeft={t('stats.ui.poolSummary.metricStandardLeft', {
            six: poolSummaries.standard.six,
          })}
          metricRight={t('stats.ui.poolSummary.metricStandardRight', {
            avg: formatMaybeNumber(poolSummaries.standard.sixAvg),
          })}
          counts={poolSummaries.standard.counts}
          prefersReducedMotion={prefersReducedMotion}
          accentClassName="text-fg-0"
        />
      </div>
      {/* Existing pool calculations and detailed milestones remain intact. */}
      <Card id="pool-archive" className="scroll-mt-6">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="hidden size-10 items-center justify-center bg-bg-2 text-fg-1 sm:flex">
                <BarChart3 size={20} className="text-fg-1" />
              </div>
              <div>
                <h2 className="text-base font-bold">{t('workspace.pools')}</h2>
                <p className="mt-1 text-xs text-fg-2">{t('workspace.poolsHint')}</p>
              </div>
            </div>

            <div className="flex items-center justify-end">
              <FiveStarSwitch value={showFiveStars} onToggle={() => setShowFiveStars((v) => !v)} />
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-5 p-4 lg:grid-cols-[140px_minmax(0,1fr)] xl:grid-cols-[160px_minmax(0,1fr)]">
          {/* 卡池分类 */}
          <div
            className="flex flex-wrap gap-2 self-start lg:flex-col"
            role="group"
            aria-label={t('workspace.poolCategory')}
          >
            {tabs
              .filter((tab) => tab !== 'other' || poolGroupedData.other.length > 0)
              .map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className="flex flex-1 items-center justify-between gap-2 border-l-3 border-transparent bg-bg-2 px-3 py-3 text-left text-xs text-fg-1 aria-pressed:border-brand aria-pressed:bg-fg-0 aria-pressed:font-semibold aria-pressed:text-bg-1 hover:bg-bg-3 aria-pressed:hover:bg-fg-0 [&_span]:text-inherit lg:flex-none"
                  aria-pressed={activePoolTab === tab}
                  onClick={() =>
                    setTabSelection({
                      selected: tab,
                      direction: tabs.indexOf(tab) >= tabs.indexOf(activePoolTab) ? 1 : -1,
                    })
                  }
                >
                  {t(POOL_TAB_LABEL_KEYS[tab])}
                  <span className="ml-1.5 text-xs text-fg-2">({getTabCount(tab)})</span>
                </button>
              ))}
          </div>

          {/* 卡池详情 */}
          <div className="min-h-56 min-w-0">
            {selectedGroups.length > 0 ? (
              <div className="mb-4 flex justify-end [&_label]:flex [&_label]:items-center [&_label]:gap-3 [&_label]:text-xs [&_label]:text-fg-2 [&_select]:min-w-0 [&_select]:max-w-full [&_select]:rounded-full [&_select]:border [&_select]:border-border [&_select]:bg-bg-1 [&_select]:px-3 [&_select]:py-2 [&_select]:text-fg-0">
                <label>
                  <span>{t('workspace.choosePool')}</span>
                  <select
                    value={selectedPoolId}
                    aria-label={t('workspace.choosePool')}
                    onChange={(event) =>
                      setPoolSelection({
                        context: poolContextKey,
                        tab: activePoolTab,
                        id: event.target.value,
                      })
                    }
                  >
                    <option value="all">{t('workspace.allPools')}</option>
                    {selectedGroups.map((group) => (
                      <option key={group.poolId} value={group.poolId}>
                        {group.poolName}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
            {/* 限定池 - 分池展示 */}
            {activePoolTab === 'special' && (
              <div className="space-y-3">
                {poolGroupedData.special.length === 0 ? (
                  <div className="text-center py-8 text-fg-2">
                    <User size={32} className="mx-auto mb-2 opacity-30" />
                    <p>{t('stats.ui.poolEmpty.special')}</p>
                  </div>
                ) : (
                  <>
                    <SharedSpecialPityCard pityStatus={specialSharedPityStatus} />
                    {poolGroupedData.special
                      .filter(
                        (group) => selectedPoolId === 'all' || group.poolId === selectedPoolId,
                      )
                      .map((group, index) => (
                        <PoolGroupCard
                          key={`${selectedPoolId}:${group.poolId}`}
                          group={group}
                          showFiveStars={showFiveStars}
                          defaultExpanded={index === 0}
                        />
                      ))}
                  </>
                )}
              </div>
            )}

            {activePoolTab === 'other' && (
              <div className="space-y-3">
                {poolGroupedData.other
                  .filter((group) => selectedPoolId === 'all' || group.poolId === selectedPoolId)
                  .map((group, index) => (
                    <PoolGroupCard
                      key={`${selectedPoolId}:${group.poolId}`}
                      group={group}
                      showFiveStars={showFiveStars}
                      defaultExpanded={index === 0}
                    />
                  ))}
              </div>
            )}

            {/* 武器池 - 分池展示 */}
            {activePoolTab === 'weapon' && (
              <div className="space-y-3">
                {poolGroupedData.weapon.length === 0 ? (
                  <div className="text-center py-8 text-fg-2">
                    <Sword size={32} className="mx-auto mb-2 opacity-30" />
                    <p>{t('stats.ui.poolEmpty.weapon')}</p>
                  </div>
                ) : (
                  poolGroupedData.weapon
                    .filter((group) => selectedPoolId === 'all' || group.poolId === selectedPoolId)
                    .map((group, index) => (
                      <WeaponPoolCard
                        key={`${selectedPoolId}:${group.poolId}`}
                        group={group}
                        showFiveStars={showFiveStars}
                        defaultExpanded={index === 0}
                      />
                    ))
                )}
              </div>
            )}

            {/* 常驻池 - 直接展示 */}
            {activePoolTab === 'standard' && (
              <div className="min-w-0">
                <FixedPoolCard
                  poolName={t('stats.ui.poolTabs.standard')}
                  records={poolGroupedData.standard}
                  showFiveStars={showFiveStars}
                  showTitle={false}
                  isStandardPool={true}
                />
              </div>
            )}

            {/* 新手池 - 直接展示 */}
            {activePoolTab === 'beginner' && (
              <div className="min-w-0">
                <FixedPoolCard
                  poolName={t('stats.ui.poolTabs.beginner')}
                  records={poolGroupedData.beginner}
                  showFiveStars={showFiveStars}
                  showTitle={false}
                />
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default StatsPage;
