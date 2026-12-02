/**
 * StatsPage 池卡片相关组件
 */

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  TrendingUp,
  Star,
  AlertCircle,
  Sparkles,
  ChevronDown,
  Gift,
} from 'lucide-react';
import { CharacterAvatar, WeaponAvatar, PityStatusPanel, HelpTooltip } from '../../components';
import {
  getCharacterId,
  isUpItem,
  sortRecordsByTimeAndSeq,
  calculateArmoryQuota,
  formatArmoryQuota,
  type PoolConfig,
  type PityStatus,
  type FreeSegmentStats,
} from '../../../lib/poolUtils';
import type { UnifiedGachaRecord } from '../../../lib/storage';
import type { PitySegment, PoolGroupStats, WeaponPoolGroupStats, SpecialMilestones } from './types';
import { groupById, resolveWeaponId, calculatePoolSegments } from './utils';
import { getPoolAvatarIds } from '../../../lib/poolAvatars';

/** 计数徽章 */
export function CountBadge({ count }: { count: number }) {
  const { t } = useTranslation();
  if (count <= 1) return null;
  const label = count >= 100 ? '99+' : String(count);
  return (
    <span
      className="absolute -top-1 -right-1 px-1.5 h-[16px] rounded-[6px] bg-amber-500 text-black text-[11px] font-extrabold leading-[16px] shadow-md"
      aria-label={t('stats.ui.countTimes', { count })}
      title={t('stats.ui.countTimes', { count })}
    >
      {label}
    </span>
  );
}

/** 五星展示开关 */
export function FiveStarSwitch({
  value,
  onToggle,
  className,
}: {
  value: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={value}
      title={t(value ? 'stats.ui.fiveStarSwitchOnTitle' : 'stats.ui.fiveStarSwitchOffTitle')}
      className={`group inline-flex items-center gap-2 whitespace-nowrap border border-border rounded-sm px-2.5 py-2 text-xs text-fg-1 ${className ?? ''}`}
    >
      <Sparkles size={14} />
      <span>{t('stats.ui.fiveStarSwitch')}</span>
      <span className="h-4 w-7 bg-bg-3 p-0.5 group-aria-pressed:bg-[#303030]" aria-hidden="true">
        <i className="block size-3 bg-fg-2 transition-transform group-aria-pressed:translate-x-3 group-aria-pressed:bg-brand" />
      </span>
    </button>
  );
}

/** 共享保底卡片 */
export function SharedSpecialPityCard({ pityStatus }: { pityStatus: PityStatus }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const panelId = 'shared-special-pity-panel';

  return (
    <div className="border border-border rounded-md overflow-hidden">
      <button
        type="button"
        className="w-full px-4 py-3 bg-bg-2/80 backdrop-blur-sm flex items-center justify-between hover:bg-bg-3/90 transition-colors"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls={panelId}
      >
        <div className="flex items-center gap-3 flex-wrap">
          <span className="font-medium text-fg-0">{t('stats.ui.sharedPityTitle')}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-fg-0">
            {t('stats.ui.currentPityLabel', { count: pityStatus.pityTo6Star })}
          </span>
          <ChevronDown
            size={16}
            className={`text-fg-2 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </div>
      </button>
      <div
        id={panelId}
        className="invisible grid grid-rows-[0fr] transition-[grid-template-rows,visibility] duration-180 data-[expanded=true]:visible data-[expanded=true]:grid-rows-[1fr] motion-reduce:transition-none relative"
        data-expanded={expanded ? 'true' : 'false'}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="px-4 py-3 bg-bg-1/60">
            <PityStatusPanel pityStatus={pityStatus} isSpecialPool={false} borderless />
          </div>
        </div>
      </div>
    </div>
  );
}

/** 武器池卡片 */
export function WeaponPoolCard({
  group,
  showFiveStars,
  defaultExpanded = true,
}: {
  group: WeaponPoolGroupStats;
  showFiveStars: boolean;
  defaultExpanded?: boolean;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const panelId = `weapon-pool-${group.poolId}`;

  const { status } = group;
  const isRerunPool = group.poolId.startsWith('rerun_');
  const upName = group.poolConfig?.pool?.up6_name;

  const upWeaponIds = getPoolAvatarIds(group.poolId, 'weapon', group.poolConfig);
  const boxName =
    group.poolConfig?.pool?.gift_weapon_box_name || t('stats.ui.weaponPool.fallbackBox');
  const giftName =
    group.poolConfig?.pool?.gift_weapon_reward_name || t('stats.ui.weaponPool.fallbackGift');

  // 所有申领记录（倒序，最新的在前）
  const allSessions = [...group.sessions].reverse();

  const nextRewardText = status.nextCumulativeReward
    ? t('stats.ui.weaponPool.nextRewardText', {
        reward: status.nextCumulativeReward.type === 'box' ? boxName : giftName,
        remaining: t('stats.ui.weaponPool.remainingSessions', {
          count: status.nextCumulativeReward.remainingSessions,
        }),
        session: t('stats.ui.weaponPool.sessionNo', {
          no: status.nextCumulativeReward.atSessionNo,
        }),
      })
    : t('stats.ui.weaponPool.none');

  // 武器池保底进度条动画
  const pct6Star = Math.min((status.sessionsSinceLastSixStar / 4) * 100, 100);
  const pctUp = status.hasUp6 ? 100 : Math.min(((8 - status.sessionsToUp6HardPity) / 8) * 100, 100);

  return (
    <div className="border border-border rounded-md overflow-hidden relative group">
      <button
        className="w-full px-4 py-3 pr-12 flex items-center justify-between gap-3 bg-bg-2 hover:bg-bg-3 transition-colors"
        onClick={() => setExpanded(!expanded)}
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
      >
        <div className="flex items-center gap-3 flex-wrap">
          <span className="font-medium text-fg-0 drop-shadow-sm flex items-center gap-2">
            <span className="flex items-center gap-1">
              {upWeaponIds.length ? (
                upWeaponIds.map((id) => (
                  <WeaponAvatar
                    key={id}
                    weaponId={id}
                    rarity={6}
                    size="sm"
                    isUp
                    className="drop-shadow-md"
                  />
                ))
              ) : (
                <WeaponAvatar rarity={6} size="sm" />
              )}
            </span>
            {group.poolName}
          </span>
          <span className="text-sm text-fg-1 drop-shadow-sm">
            {t('stats.ui.weaponPool.totalSessions', { count: status.totalSessions })}
          </span>
          {status.sixStarCount > 0 && (
            <span className="text-sm text-orange-500 drop-shadow-sm">
              {t('stats.ui.poolSummary.sixStarLabel', { count: status.sixStarCount })}
            </span>
          )}
          {showFiveStars &&
            (() => {
              const fiveStarCount = group.sessions.reduce(
                (sum, s) => sum + s.records.filter((r) => r.rarity === 5).length,
                0,
              );
              return fiveStarCount > 0 ? (
                <span className="text-sm text-amber-700 dark:text-amber-400 drop-shadow-sm">
                  {t('stats.ui.poolSummary.fiveStarLabel', { count: fiveStarCount })}
                </span>
              ) : null;
            })()}
          {/* 歪的数量 */}
          {(() => {
            const offBannerCount = group.poolConfig?.pool.up6_ids.length
              ? status.sixStarCount - status.up6Count
              : 0;
            return offBannerCount > 0 ? (
              <span className="text-sm text-red-700 dark:text-red-400 drop-shadow-sm">
                {t('stats.ui.poolSummary.offBannerLabel', { count: offBannerCount })}
              </span>
            ) : null;
          })()}
        </div>
        <ChevronDown
          size={16}
          className={`text-fg-2 transition-transform drop-shadow-sm flex-shrink-0 ${expanded ? 'rotate-180' : ''}`}
        />
      </button>

      <div
        id={panelId}
        className="invisible grid grid-rows-[0fr] transition-[grid-template-rows,visibility] duration-180 data-[expanded=true]:visible data-[expanded=true]:grid-rows-[1fr] motion-reduce:transition-none"
        data-expanded={expanded ? 'true' : 'false'}
      >
        <div className="min-h-0 overflow-hidden">
          {/* 标题与内容分隔线 */}
          <div className="my-2 h-px bg-border mx-4" aria-hidden="true" />

          {/* 内容区域 */}
          <div className="px-4 pt-4 pb-3 space-y-3 bg-bg-1/95 ">
            {/* 申领记录 */}
            <div className="space-y-1 divide-y divide-border/30">
              {allSessions.length === 0 ? (
                <div className="text-fg-2 text-sm py-2">{t('stats.ui.weaponPool.noRecords')}</div>
              ) : (
                allSessions.map((s) => {
                  const rewardLabel = s.cumulativeReward
                    ? s.cumulativeReward === 'box'
                      ? boxName
                      : giftName
                    : undefined;
                  const sixStarWeapons = s.sixStars.map((r) => ({
                    id: resolveWeaponId(r, group.poolConfig),
                    name: r.itemName,
                    isUp: isUpItem(r.itemName, group.poolConfig, r.weaponId),
                  }));
                  const hasSixStar = s.sixStars.length > 0;
                  const fiveStarWeapons = showFiveStars
                    ? s.records
                        .filter((r) => r.rarity === 5)
                        .map((r) => ({
                          id: resolveWeaponId(r, group.poolConfig),
                          name: r.itemName,
                          isUp: false,
                        }))
                    : [];
                  const countedFiveStarWeapons = showFiveStars ? groupById(fiveStarWeapons) : [];

                  return (
                    <div key={`${group.poolId}_${s.sessionNo}_${s.gachaTs}`} className="py-1.5">
                      <div className="flex items-center gap-3">
                        {/* 左侧：武器头像区域 */}
                        <div className="flex items-center gap-2 w-36 flex-shrink-0">
                          {hasSixStar ? (
                            <>
                              <div className="flex items-center gap-1">
                                {sixStarWeapons.map((w, idx) => (
                                  <span
                                    key={`${w.id ?? w.name}_${idx}`}
                                    className="relative inline-flex"
                                  >
                                    <WeaponAvatar
                                      weaponId={w.id}
                                      rarity={6}
                                      size="md"
                                      isUp={w.isUp}
                                      showOffBanner={!w.isUp && !!upName}
                                    />
                                  </span>
                                ))}
                              </div>
                              <span className="text-orange-500 font-medium truncate text-sm min-w-0">
                                {sixStarWeapons.map((w) => w.name).join('、')}
                              </span>
                            </>
                          ) : (
                            <>
                              <WeaponAvatar rarity={6} size="md" isEmpty emptyType="failed" />
                              <span className="text-fg-2 text-sm">
                                {t('stats.ui.weaponPool.noSixStar')}
                              </span>
                            </>
                          )}
                        </div>

                        {/* 右侧：申领次数标签 */}
                        <div className="flex-1 flex items-center justify-end gap-2">
                          {rewardLabel && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs bg-cyan-500/20 text-cyan-700 dark:text-cyan-400">
                              <Gift size={10} />
                              {rewardLabel}
                            </span>
                          )}
                          <span
                            className={`text-sm font-medium ${hasSixStar ? 'text-orange-500' : 'text-fg-1'}`}
                          >
                            {t('stats.ui.weaponPool.sessionNo', { no: s.sessionNo })}
                          </span>
                        </div>
                      </div>

                      {/* 五星武器展示 */}
                      {showFiveStars && countedFiveStarWeapons.length > 0 && (
                        <div className="mt-1.5 pl-10">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {countedFiveStarWeapons.slice(0, 14).map((w) => (
                              <span
                                key={w.id}
                                className="relative inline-flex"
                                title={`${w.name} (${w.count})`}
                              >
                                <WeaponAvatar weaponId={w.id} rarity={5} size="sm" />
                                <CountBadge count={w.count} />
                              </span>
                            ))}
                            {countedFiveStarWeapons.length > 14 && (
                              <span className="text-xs text-fg-2">
                                +{countedFiveStarWeapons.length - 14}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {!group.poolConfig?.pool.up6_ids.length && (
              <p className="text-xs text-fg-2">{t('stats.ui.missingPoolMetadata')}</p>
            )}
            {/* 重构池需要官方累计计数，不能用当期普通武器池规则推算。 */}
            {isRerunPool ? (
              <p className="text-xs text-fg-2">{t('stats.ui.otherPoolPityHint')}</p>
            ) : (
              group.poolConfig && (
                <div className="rounded-md border border-border/50 bg-bg-2/40 px-3 py-3 space-y-3">
                  {/* 标题 */}
                  <div className="flex items-center gap-2 text-sm font-medium text-fg-0">
                    <TrendingUp size={14} className="text-blue-700 dark:text-blue-400" />
                    <span>{t('stats.ui.weaponPool.pityTitle')}</span>
                  </div>

                  {/* 6星保底进度 */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-orange-500" />
                        <span className="text-fg-1">{t('stats.ui.weaponPool.pitySixStar')}</span>
                      </div>
                      <span
                        className={`font-medium ${status.sessionsSinceLastSixStar >= 4 ? 'text-red-700 dark:text-red-400' : 'text-fg-1'}`}
                      >
                        {status.sessionsSinceLastSixStar}/4
                      </span>
                    </div>
                    <div className="h-2 bg-bg-3 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-250 ease-out motion-reduce:transition-none ${status.sessionsSinceLastSixStar >= 4 ? 'bg-[#b96658]' : 'bg-[#c99550]'}`}
                        style={{ width: `${pct6Star}%` }}
                      />
                    </div>
                  </div>

                  {/* UP保底进度 */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-purple-500" />
                        <span className="text-fg-1">{t('stats.ui.weaponPool.pityUp')}</span>
                      </div>
                      <span
                        className={`font-medium ${status.hasUp6 ? 'text-green-700 dark:text-green-400' : 'text-fg-1'}`}
                      >
                        {status.hasUp6
                          ? t('stats.ui.weaponPool.hasUp')
                          : `${8 - status.sessionsToUp6HardPity}/8`}
                      </span>
                    </div>
                    <div className="h-2 bg-bg-3 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-250 ease-out motion-reduce:transition-none ${status.hasUp6 ? 'bg-[#77956d]' : 'bg-[#9785aa]'}`}
                        style={{ width: `${pctUp}%` }}
                      />
                    </div>
                    {status.hasUp6 && (
                      <div className="text-xs text-green-700 dark:text-green-400 font-medium">
                        {t('stats.ui.weaponPool.hasUp')}
                      </div>
                    )}
                  </div>

                  {/* 累计奖励信息 */}
                  <div className="pt-2 border-t border-border/30 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs">
                      <Gift size={12} className="text-cyan-700 dark:text-cyan-400" />
                      <span className="text-fg-1 font-medium">
                        {t('stats.ui.weaponPool.cumulativeRewardsTitle')}
                      </span>
                    </div>
                    <div className="text-xs text-fg-2">
                      <span className="text-fg-1">{t('stats.ui.weaponPool.next')}</span>
                      <span className="text-cyan-700 dark:text-cyan-400 font-medium ml-1">
                        {nextRewardText}
                      </span>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 免费十连展示组件（仅在有免费十连数据时显示）
 */
export function FreeSegmentDisplay({
  freeSegment,
  poolConfig,
}: {
  freeSegment: FreeSegmentStats;
  poolConfig: PoolConfig | null;
}) {
  const { t } = useTranslation();
  const { hasFree, freeSixStar, freeSixStarIsUp, freeCount } = freeSegment;

  // 只在有免费十连数据时显示
  if (!hasFree || freeCount === 0) return null;

  const charId =
    freeSixStar?.charId ||
    (freeSixStar && poolConfig ? getCharacterId(freeSixStar.itemName, poolConfig) : undefined);

  return (
    <div className="flex items-center gap-3 py-1.5 bg-green-500/5 rounded-md px-2 border border-green-500/20">
      {/* 左侧：角色头像或叉号 */}
      <div className="flex items-center gap-2 w-25 shrink-0 sm:w-32">
        <CharacterAvatar
          charId={charId}
          size="md"
          isUp={freeSixStarIsUp}
          showOffBanner={!!freeSixStar && !!poolConfig?.pool.up6_ids.length && !freeSixStarIsUp}
          isEmpty={!freeSixStar}
          emptyType="failed"
        />
        {freeSixStar ? (
          <span className="text-orange-500 font-medium truncate text-sm">
            {freeSixStar.itemName}
          </span>
        ) : (
          <span className="text-fg-2 text-sm">{t('stats.ui.freeSegment.noUp')}</span>
        )}
      </div>

      {/* 说明文字 */}
      <div className="flex-1 text-sm text-fg-1">{t('stats.ui.freeSegment.title')}</div>

      {/* 免费标记 */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <span className="text-sm font-medium text-green-700 dark:text-green-400">
          {freeCount} {t('stats.pulls')}
        </span>
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs bg-green-500/20 text-green-700 dark:text-green-400">
          <Gift size={10} />
          {t('stats.ui.freeSegment.free')}
        </span>
      </div>
    </div>
  );
}

/**
 * 里程碑进度条面板 - 显示 60/120/240 三个里程碑进度
 */
export function MilestoneProgressPanel({ milestones }: { milestones: SpecialMilestones }) {
  const { t } = useTranslation();

  // 动画状态

  // 计算各进度条百分比
  const pct60 = Math.min((milestones.nonFreePulls / 60) * 100, 100);
  const pct120 = Math.min((milestones.nonFreePulls / 120) * 100, 100);
  // 240 抽可以重复获取，显示当前周期的进度
  const currentCycle240 = milestones.nonFreePulls % 240;
  const pct240 =
    milestones.token240Times > 0 && currentCycle240 === 0
      ? 100
      : Math.min((currentCycle240 / 240) * 100, 100);

  return (
    <div className="rounded-md border border-border/50 bg-bg-2/40 px-3 py-3 space-y-3">
      {/* 标题行 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-fg-0">
          <Gift size={14} className="text-purple-700 dark:text-purple-400" />
          <span>{t('stats.ui.milestones.currentPeriod')}</span>
          <span className="text-fg-1 font-normal">
            {milestones.nonFreePulls} {t('stats.pulls')}
          </span>
        </div>
        <span className="text-xs text-fg-2">{t('stats.ui.milestones.note')}</span>
      </div>

      {/* 60抽 寻访情报书 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span className="text-fg-1">{t('stats.ui.milestones.infoBook')}</span>
          </div>
          <span
            className={`font-medium ${milestones.hasInfoBook60 ? 'text-green-700 dark:text-green-400' : 'text-fg-1'}`}
          >
            {Math.min(milestones.nonFreePulls, 60)}/60
          </span>
        </div>
        <div className="h-2 bg-bg-3 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-[width] duration-250 ease-out motion-reduce:transition-none ${milestones.hasInfoBook60 ? 'bg-[#77956d]' : 'bg-[#baa25e]'}`}
            style={{ width: `${pct60}%` }}
          />
        </div>
        {milestones.hasInfoBook60 && (
          <div className="text-xs text-green-700 dark:text-green-400 font-medium">
            {t('stats.ui.milestones.obtained')}
          </div>
        )}
      </div>

      {/* 120抽 UP大保底 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-500" />
            <span className="text-fg-1">{t('stats.ui.milestones.up120')}</span>
          </div>
          <span
            className={`font-medium ${milestones.hasUp6 ? 'text-green-700 dark:text-green-400' : 'text-fg-1'}`}
          >
            {Math.min(milestones.nonFreePulls, 120)}/120
          </span>
        </div>
        <div className="h-2 bg-bg-3 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-[width] duration-250 ease-out motion-reduce:transition-none ${milestones.hasUp6 ? 'bg-[#77956d]' : 'bg-[#9785aa]'}`}
            style={{ width: `${pct120}%` }}
          />
        </div>
        {milestones.hasUp6 && (
          <div className="text-xs text-green-700 dark:text-green-400 font-medium">
            {t('stats.ui.weaponPool.hasUp')}
          </div>
        )}
      </div>

      {/* 240抽 自选信物 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-cyan-500" />
            <span className="text-fg-1">{t('stats.ui.milestones.token240')}</span>
            {milestones.token240Times > 0 && (
              <span className="text-cyan-700 dark:text-cyan-400 text-[10px] px-1 py-0.5 rounded bg-cyan-500/15">
                ×{milestones.token240Times}
              </span>
            )}
          </div>
          <span className="font-medium text-fg-1">
            {milestones.token240Times > 0 && currentCycle240 === 0
              ? '240/240'
              : `${currentCycle240}/240`}
          </span>
        </div>
        <div className="h-2 bg-bg-3 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-[width] duration-250 ease-out motion-reduce:transition-none ${milestones.token240Times > 0 && currentCycle240 === 0 ? 'bg-[#77956d]' : 'bg-[#6e969b]'}`}
            style={{ width: `${pct240}%` }}
          />
        </div>
        {milestones.token240Times > 0 && (
          <div className="text-xs text-cyan-700 dark:text-cyan-400">
            {t('stats.ui.milestones.times', { count: milestones.token240Times })}
            {milestones.pullsToNextToken240 > 0 && currentCycle240 > 0 && (
              <span className="text-fg-2 ml-1">
                {t('stats.ui.milestones.nextRemaining', { count: milestones.pullsToNextToken240 })}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 进度条组件 - 显示单个6星进度
 */
export function PityProgressBar({
  segment,
  poolConfig,
  showFiveStars,
  maxPulls = 80,
}: {
  segment: PitySegment;
  poolConfig: PoolConfig | null;
  showFiveStars: boolean;
  maxPulls?: number;
}) {
  const { t } = useTranslation();
  const percentage = Math.min((segment.pulls / maxPulls) * 100, 100);
  const hasSixStar = !!segment.sixStar;

  // 根据抽数决定颜色（抽数越多越倒霉）
  const getBarColor = () => {
    if (segment.pulls <= 20) return 'bg-[#77956d]';
    if (segment.pulls <= 40) return 'bg-[#baa25e]';
    return 'bg-[#b96658]';
  };

  const countedFiveStars = (() => {
    if (!showFiveStars) return [];
    const items = (segment.fiveStars ?? []).map((r) => ({
      id: r.charId ?? getCharacterId(r.itemName, poolConfig),
      name: r.itemName,
      isUp: false,
    }));
    return groupById(items);
  })();

  return (
    <div className="py-1.5">
      <div className="flex items-center gap-3">
        {/* 左侧：角色头像或问号 */}
        <div className="flex items-center gap-2 w-25 shrink-0 sm:w-32">
          <CharacterAvatar
            charId={segment.charId}
            rarity={6}
            size="md"
            isUp={segment.isUp}
            showOffBanner={hasSixStar && segment.isUp === false}
            isEmpty={!hasSixStar}
            emptyType="unknown"
          />
          {hasSixStar ? (
            <span className="text-orange-500 font-medium truncate text-sm">
              {segment.sixStar!.itemName}
            </span>
          ) : (
            <span className="text-fg-2 text-sm">{t('stats.ui.progress.notObtained')}</span>
          )}
        </div>

        {/* 进度条和抽数一起 */}
        <div className="flex-1 flex items-center gap-2">
          <div className="flex-1 h-4 bg-bg-3 rounded-md overflow-hidden relative">
            <div
              className={`h-full ${getBarColor()} transition-[width] duration-250 ease-out motion-reduce:transition-none rounded-md`}
              style={{ width: `${percentage}%` }}
            />
          </div>
          {/* 抽数跟随进度条一起动画 */}
          <span
            className="text-sm font-medium text-fg-1 whitespace-nowrap tabular-nums"
            style={{
              opacity: percentage > 0 ? 1 : 0,
              transform: `translateX(${percentage > 0 ? 0 : -8}px)`,
            }}
          >
            {segment.pulls} {t('stats.pulls')}
          </span>
        </div>
      </div>

      {showFiveStars && countedFiveStars.length > 0 && (
        <div className="mt-1 sm:pl-36">
          <div className="flex flex-wrap items-center gap-1.5">
            {countedFiveStars.slice(0, 14).map((c) => (
              <span key={c.id} className="relative inline-flex" title={`${c.name} (${c.count})`}>
                <CharacterAvatar charId={c.id} rarity={5} size="sm" />
                <CountBadge count={c.count} />
              </span>
            ))}
            {countedFiveStars.length > 14 && (
              <span className="text-xs text-fg-2">+{countedFiveStars.length - 14}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 单个池子的展示组件
 */
export function PoolGroupCard({
  group,
  showFiveStars,
  defaultExpanded = true,
}: {
  group: PoolGroupStats;
  showFiveStars: boolean;
  defaultExpanded?: boolean;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [pityExpanded, setPityExpanded] = useState(false);
  const panelId = `pool-group-${group.poolId}`;

  // 判断是否为限定池
  const isSpecialPool = group.poolId.startsWith('special');

  const upCharIds = getPoolAvatarIds(group.poolId, 'character', group.poolConfig);

  return (
    <div className="border border-border rounded-md overflow-hidden relative group">
      <div className="relative">
        <button
          className="w-full px-4 py-3 pr-12 flex items-center justify-between gap-3 bg-bg-2 hover:bg-bg-3 transition-colors"
          onClick={() => setExpanded(!expanded)}
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
        >
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-medium text-fg-0 drop-shadow-sm flex items-center gap-2">
              <span className="flex items-center gap-1">
                {upCharIds.length ? (
                  upCharIds.map((id) => (
                    <CharacterAvatar
                      key={id}
                      charId={id}
                      rarity={6}
                      size="sm"
                      isUp
                      className="drop-shadow-md"
                    />
                  ))
                ) : (
                  <CharacterAvatar rarity={6} size="sm" />
                )}
              </span>
              {group.poolName}
            </span>
            <span className="text-sm text-fg-1 drop-shadow-sm">
              {t('stats.ui.poolSummary.subtitle', { count: group.total })}
            </span>
            {group.sixStarCount > 0 && (
              <span className="text-sm text-orange-500 drop-shadow-sm">
                {t('stats.ui.poolSummary.sixStarLabel', { count: group.sixStarCount })}
              </span>
            )}
            {showFiveStars && group.fiveStarCount > 0 && (
              <span className="text-sm text-amber-700 dark:text-amber-400 drop-shadow-sm">
                {t('stats.ui.poolSummary.fiveStarLabel', { count: group.fiveStarCount })}
              </span>
            )}
            {/* 歪的数量 */}
            {(() => {
              const offBannerCount = group.segments.filter(
                (s) => s.sixStar && s.isUp === false,
              ).length;
              return offBannerCount > 0 ? (
                <span className="text-sm text-red-700 dark:text-red-400 drop-shadow-sm">
                  {t('stats.ui.poolSummary.offBannerLabel', { count: offBannerCount })}
                </span>
              ) : null;
            })()}
            {/* 武库配额 */}
            {group.armoryQuota > 0 && (
              <span className="flex items-center gap-1 text-sm drop-shadow-sm">
                <img
                  src="/game/currencies/gameEntryId=930.png"
                  alt={t('stats.ui.armoryQuota')}
                  className="w-4 h-4"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
                <span className="text-fg-1">{t('stats.ui.armoryQuotaProduced')}</span>
                <span className="text-fg-0 tabular-nums">
                  {formatArmoryQuota(group.armoryQuota)}
                </span>
              </span>
            )}
          </div>
          <ChevronDown
            size={16}
            className={`text-fg-2 transition-transform drop-shadow-sm flex-shrink-0 ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
        {group.armoryQuota > 0 ? (
          <HelpTooltip
            text={t('stats.ui.calcMayDifferHint')}
            className="absolute top-[50%] right-[13px] -translate-y-1/2"
          />
        ) : null}
      </div>

      {/* 展开内容 */}
      <div
        id={panelId}
        className="invisible grid grid-rows-[0fr] transition-[grid-template-rows,visibility] duration-180 data-[expanded=true]:visible data-[expanded=true]:grid-rows-[1fr] motion-reduce:transition-none"
        data-expanded={expanded ? 'true' : 'false'}
      >
        <div className="min-h-0 overflow-hidden">
          {/* 标题与内容分隔线 */}
          <div className="my-2 h-px bg-border mx-4" aria-hidden="true" />

          {/* 内容区域 */}
          <div className="px-4 pt-4 pb-3 space-y-3 bg-bg-1/95 ">
            {/* 6星进度条列表 */}
            <div className="space-y-1">
              {group.segments.map((segment, idx) => (
                <PityProgressBar
                  key={idx}
                  segment={segment}
                  poolConfig={group.poolConfig}
                  showFiveStars={showFiveStars}
                />
              ))}
            </div>

            {/* 免费十连展示（仅在有数据时显示，在进度条之后） */}
            <FreeSegmentDisplay freeSegment={group.freeSegment} poolConfig={group.poolConfig} />
            {!group.poolConfig?.pool.up6_ids.length && (
              <p className="text-xs text-fg-2">{t('stats.ui.missingPoolMetadata')}</p>
            )}

            {/* 限定池当期里程碑进度条（不含免费十连） */}
            {isSpecialPool && group.specialMilestones && (
              <MilestoneProgressPanel milestones={group.specialMilestones} />
            )}

            {/* 保底状态面板（默认折叠） */}
            <div className="border-t border-border/50 pt-3">
              {isSpecialPool ||
              !['standard', 'beginner'].includes(group.poolConfig?.pool.pool_type ?? '') ? (
                <div className="text-xs text-fg-2">
                  {t(isSpecialPool ? 'stats.ui.pityDetailsDesc' : 'stats.ui.otherPoolPityHint')}
                </div>
              ) : (
                <>
                  <button
                    className="w-full flex items-center justify-between text-sm font-medium text-fg-0 hover:text-brand transition-colors"
                    onClick={() => setPityExpanded(!pityExpanded)}
                    type="button"
                    aria-expanded={pityExpanded}
                  >
                    <span>{t('stats.ui.pityDetailsTitle')}</span>
                    <ChevronDown
                      size={16}
                      className={`text-fg-2 transition-transform ${pityExpanded ? 'rotate-180' : ''}`}
                    />
                  </button>

                  <div
                    className="invisible grid grid-rows-[0fr] transition-[grid-template-rows,visibility] duration-180 data-[expanded=true]:visible data-[expanded=true]:grid-rows-[1fr] motion-reduce:transition-none"
                    data-expanded={pityExpanded ? 'true' : 'false'}
                  >
                    <div className="min-h-0 overflow-hidden pt-3">
                      <PityStatusPanel
                        pityStatus={group.pityStatus}
                        isSpecialPool={isSpecialPool}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 固定池进度条组件（带动画）
 */
function FixedPoolProgressBar({
  segment,
  showFiveStars,
  maxPulls = 80,
}: {
  segment: PitySegment;
  showFiveStars: boolean;
  maxPulls?: number;
}) {
  const { t } = useTranslation();
  const percentage = Math.min((segment.pulls / maxPulls) * 100, 100);
  const hasSixStar = !!segment.sixStar;

  // 根据抽数决定颜色（抽数越多越倒霉）
  const getBarColor = () => {
    if (segment.pulls <= 20) return 'bg-[#77956d]';
    if (segment.pulls <= 40) return 'bg-[#baa25e]';
    return 'bg-[#b96658]';
  };

  const countedFiveStars = (() => {
    if (!showFiveStars) return [];
    const items = (segment.fiveStars ?? []).map((r) => ({
      id: r.charId,
      name: r.itemName,
      isUp: false,
    }));
    return groupById(items);
  })();

  return (
    <div className="py-1.5">
      <div className="flex items-center gap-3">
        {/* 左侧：角色头像（不显示歪标签） */}
        <div className="flex items-center gap-2 w-25 shrink-0 sm:w-32">
          <CharacterAvatar
            charId={segment.charId}
            rarity={6}
            size="md"
            isUp={false}
            showOffBanner={false}
            isEmpty={!hasSixStar}
            emptyType="unknown"
          />
          {hasSixStar ? (
            <span className="text-orange-500 font-medium truncate text-sm">
              {segment.sixStar!.itemName}
            </span>
          ) : (
            <span className="text-fg-2 text-sm">{t('stats.ui.progress.notObtained')}</span>
          )}
        </div>

        {/* 进度条和抽数一起 */}
        <div className="flex-1 flex items-center gap-2">
          <div className="flex-1 h-4 bg-bg-3 rounded-md overflow-hidden relative">
            <div
              className={`h-full ${getBarColor()} transition-[width] duration-250 ease-out motion-reduce:transition-none rounded-md`}
              style={{ width: `${percentage}%` }}
            />
          </div>
          {/* 抽数跟随进度条一起动画 */}
          <span
            className="text-sm font-medium text-fg-1 whitespace-nowrap tabular-nums"
            style={{
              opacity: percentage > 0 ? 1 : 0,
              transform: `translateX(${percentage > 0 ? 0 : -8}px)`,
            }}
          >
            {segment.pulls} {t('stats.pulls')}
          </span>
        </div>
      </div>

      {showFiveStars && countedFiveStars.length > 0 && (
        <div className="mt-1 sm:pl-36">
          <div className="flex flex-wrap items-center gap-1.5">
            {countedFiveStars.slice(0, 14).map((c) => (
              <span key={c.id} className="relative inline-flex" title={`${c.name} (${c.count})`}>
                <CharacterAvatar charId={c.id} rarity={5} size="sm" />
                <CountBadge count={c.count} />
              </span>
            ))}
            {countedFiveStars.length > 14 && (
              <span className="text-xs text-fg-2">+{countedFiveStars.length - 14}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 固定池（常驻/新手）的展示组件
 */
export function FixedPoolCard({
  poolName,
  records,
  showTitle = true,
  showFiveStars,
  isStandardPool = false,
}: {
  poolName: string;
  records: UnifiedGachaRecord[];
  showTitle?: boolean;
  showFiveStars: boolean;
  isStandardPool?: boolean;
}) {
  const { t } = useTranslation();
  const segments = useMemo(() => calculatePoolSegments(records, null), [records]);

  const sixStarCount = records.filter((r) => r.rarity === 6).length;
  const fiveStarCount = records.filter((r) => r.rarity === 5).length;
  // 当前保底：第一段（最新）如果没有6星，就是当前保底数
  const firstSegment = segments[0];
  const currentPity6Star = firstSegment && !firstSegment.sixStar ? firstSegment.pulls : 0;

  // 计算武库配额（常驻池专用）
  const armoryQuota = useMemo(() => {
    if (!isStandardPool) return 0;
    return calculateArmoryQuota(records);
  }, [records, isStandardPool]);

  // 计算5星保底进度（10抽保底）
  const pityTo5Star = useMemo(() => {
    if (records.length === 0) return 0;
    // 按时间正序排列
    const sorted = sortRecordsByTimeAndSeq(records);
    let count = 0;
    // 从最新的记录往前数
    for (let i = sorted.length - 1; i >= 0; i--) {
      const r = sorted[i];
      if (!r || r.rarity >= 5) break;
      count++;
    }
    return count;
  }, [records]);

  // 计算300抽自选进度（常驻池专用）
  const selectProgress = useMemo(() => {
    if (!isStandardPool) return { total: 0, times: 0, remaining: 300 };
    const total = records.length;
    const times = Math.floor(total / 300);
    const remaining = 300 - (total % 300);
    return { total, times, remaining: remaining === 300 ? 0 : remaining };
  }, [records, isStandardPool]);

  // 常驻池保底进度条动画
  const pct6Star = Math.min((currentPity6Star / 80) * 100, 100);
  const pct5Star = Math.min((pityTo5Star / 10) * 100, 100);
  const pct300 =
    selectProgress.times >= 1 ? 100 : Math.min(((records.length % 300) / 300) * 100, 100);

  if (records.length === 0) {
    return (
      <div className="text-center py-8 text-fg-2">
        <BarChart3 size={32} className="mx-auto mb-2 opacity-30" />
        <p>{t('stats.ui.poolEmpty.fixed')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {showTitle && <div className="text-sm font-medium text-fg-0 px-1">{poolName}</div>}

      {/* 概要信息 */}
      <div className="flex items-center gap-4 px-1 py-2 flex-wrap">
        <span className="text-fg-1">
          {t('stats.ui.poolSummary.subtitle', { count: records.length })}
        </span>
        <span className="text-sm text-orange-500">
          {t('stats.ui.poolSummary.sixStarLabel', { count: sixStarCount })}
        </span>
        {showFiveStars && fiveStarCount > 0 && (
          <span className="text-sm text-amber-700 dark:text-amber-400">
            {t('stats.ui.poolSummary.fiveStarLabel', { count: fiveStarCount })}
          </span>
        )}
        {/* 武库配额（常驻池专用） */}
        {isStandardPool && armoryQuota > 0 && (
          <span className="flex items-center gap-1 text-sm">
            <img
              src="/game/currencies/gameEntryId=930.png"
              alt={t('stats.ui.armoryQuota')}
              className="w-4 h-4"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <span className="text-fg-1">{t('stats.ui.armoryQuotaProduced')}</span>
            <span className="text-cyan-700 dark:text-cyan-400">
              {formatArmoryQuota(armoryQuota)}
            </span>
          </span>
        )}
      </div>

      {/* 非常驻池的当前保底显示 */}
      {!isStandardPool && currentPity6Star > 0 && (
        <div className="px-1 text-sm text-fg-1">
          {t('stats.ui.currentPityLabel', { count: currentPity6Star })}
        </div>
      )}

      {/* 进度条列表（常驻和新手池不显示"歪"标签） */}
      <div className="space-y-1">
        {segments.map((segment, idx) => (
          <FixedPoolProgressBar key={idx} segment={segment} showFiveStars={showFiveStars} />
        ))}
      </div>

      {/* 常驻池保底状态面板（放在底部） */}
      {isStandardPool && (
        <div className="rounded-md border border-border/50 bg-bg-2/50 p-4 space-y-3">
          {/* 标题 */}
          <div className="flex items-center gap-2 text-sm font-medium text-fg-0">
            <TrendingUp size={16} className="text-blue-700 dark:text-blue-400" />
            <span>{t('stats.ui.standardPool.pityTitle')}</span>
          </div>

          {/* 保底进度 */}
          <div className="space-y-3">
            {/* 6星保底进度（抽数越多越倒霉） */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5">
                  <Star
                    size={14}
                    className={
                      currentPity6Star > 40
                        ? 'text-red-500'
                        : currentPity6Star > 20
                          ? 'text-yellow-500'
                          : 'text-green-500'
                    }
                  />
                  <span className="text-fg-1">{t('stats.ui.standardPool.pity6Star')}</span>
                </div>
                <span
                  className={`font-medium ${currentPity6Star > 40 ? 'text-red-500' : currentPity6Star > 20 ? 'text-yellow-500' : 'text-green-500'}`}
                >
                  {currentPity6Star}/80 {t('stats.pulls')}
                </span>
              </div>
              <div className="h-2 bg-bg-3 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-250 ease-out motion-reduce:transition-none ${currentPity6Star > 40 ? 'bg-red-500' : currentPity6Star > 20 ? 'bg-yellow-500' : 'bg-green-500'}`}
                  style={{ width: `${pct6Star}%` }}
                />
              </div>
            </div>

            {/* 5星保底进度 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5">
                  <Sparkles size={14} className="text-amber-700 dark:text-amber-400" />
                  <span className="text-fg-1">{t('stats.ui.standardPool.pity5Star')}</span>
                </div>
                <span
                  className={`font-medium ${pityTo5Star >= 10 ? 'text-red-500' : 'text-amber-700 dark:text-amber-400'}`}
                >
                  {pityTo5Star}/10 {t('stats.pulls')}
                </span>
              </div>
              <div className="h-2 bg-bg-3 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-250 ease-out motion-reduce:transition-none ${pityTo5Star >= 10 ? 'bg-red-500' : 'bg-amber-500'}`}
                  style={{ width: `${pct5Star}%` }}
                />
              </div>
            </div>

            {/* 300抽自选进度 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5">
                  <Gift size={14} className="text-purple-700 dark:text-purple-400" />
                  <span className="text-fg-1">{t('stats.ui.standardPool.select300')}</span>
                </div>
                {selectProgress.times >= 1 ? (
                  <span className="text-green-700 dark:text-green-400 font-medium">
                    {t('stats.ui.standardPool.obtained')}
                  </span>
                ) : (
                  <span className="text-purple-700 dark:text-purple-400 font-medium">
                    {records.length % 300}/300 {t('stats.pulls')}
                  </span>
                )}
              </div>
              <div className="h-2 bg-bg-3 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-250 ease-out motion-reduce:transition-none ${selectProgress.times >= 1 ? 'bg-[#77956d]' : 'bg-[#9785aa]'}`}
                  style={{ width: `${pct300}%` }}
                />
              </div>
              {selectProgress.times >= 1 && selectProgress.remaining > 0 && (
                <div className="text-xs text-fg-2">
                  {t('stats.ui.standardPool.nextRemaining', { count: selectProgress.remaining })}
                </div>
              )}
            </div>
          </div>

          {/* 保底说明 */}
          <div className="pt-2 border-t border-border/50 space-y-1 text-xs text-fg-2">
            <div className="flex items-center gap-1">
              <AlertCircle size={12} className="text-blue-700 dark:text-blue-400 flex-shrink-0" />
              <span>{t('stats.ui.standardPool.pityNote')}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
