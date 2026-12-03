/** 寻访统计总览。 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart3, Star, Hash, Sparkles, User, Sword, Loader2 } from 'lucide-react';
import { Card, CardContent, HelpTooltip } from '../../components';
import {
  calculateUnifiedStats,
  getPoolTypePrefix,
  type UnifiedGachaRecord,
} from '../../../lib/storage';
import type { GachaCategory } from '@efgachahelper/shared';
import { usePrefersReducedMotion } from '../../lib/usePrefersReducedMotion';
import {
  loadPoolConfig,
  isUpCharacter,
  isUpItem,
  aggregateWeaponRecordsToSessions,
} from '../../../lib/poolUtils';
import type { PoolSummaries } from './types';
import { getRarityCounts, formatMaybeNumber, calculateFeaturedPullAverage } from './utils';
import { StatCard, PoolSummaryTile } from './StatComponents';
import {
  ArchiveEmpty,
  PitySpotlight,
  SixStarJourney,
  RarityDistribution,
  RecentRecords,
} from './DashboardPanels';
import { RerunCountsPanel } from './RerunCountsPanel';
import { buildSixStarTimeline } from './timeline';
import { usePoolStatsData } from './usePoolStatsData';

/** 每抽消耗常量 */
const CRYSTAL_PER_CHARACTER_PULL = 500;
const ARMORY_QUOTA_PER_WEAPON_SESSION = 1980;

export function StatsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const {
    activeUid,
    activeAccount,
    allRecords,
    poolGroupedData,
    specialSharedPityStatus,
    loading,
  } = usePoolStatsData();
  const prefersReducedMotion = usePrefersReducedMotion();

  // 类别筛选
  const [categoryFilter, setCategoryFilter] = useState<GachaCategory | 'all'>('all');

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

  const timeline = useMemo(() => buildSixStarTimeline(records), [records]);
  const completedIntervals = timeline.filter((entry) => entry.pulls !== null);
  const averageInterval = completedIntervals.length
    ? (
        completedIntervals.reduce((total, entry) => total + (entry.pulls ?? 0), 0) /
        completedIntervals.length
      ).toFixed(1)
    : '—';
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
  if (loading) {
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
  const officialCountsPanel = activeUid && (
    <RerunCountsPanel uid={activeUid} category={categoryFilter} />
  );
  if (allRecords.length === 0)
    return (
      <div className="grid gap-5">
        {officialCountsPanel}
        <ArchiveEmpty hasAccount />
      </div>
    );

  // 计算概率
  const rate6 = stats.total > 0 ? (((stats.byRarity[6] || 0) / stats.total) * 100).toFixed(2) : '0';
  const rate5 = stats.total > 0 ? (((stats.byRarity[5] || 0) / stats.total) * 100).toFixed(2) : '0';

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
              <img src="/game/currencies/gameEntryId=926.png" alt={t('stats.ui.originium')} />
              {characterCrystalConsumedAll.toLocaleString(i18n.language)}
            </span>
          ) : null}
          {categoryFilter !== 'character' ? (
            <span>
              <img src="/game/currencies/gameEntryId=930.png" alt={t('stats.ui.armoryQuota')} />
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
            void navigate('/pools');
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
      {officialCountsPanel}
    </div>
  );
}

export default StatsPage;
