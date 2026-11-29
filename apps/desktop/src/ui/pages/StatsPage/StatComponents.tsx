/**
 * StatsPage 统计相关组件
 */

import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RarityCountMap } from './types';

/** 统计卡片 */
export function StatCard({
  icon,
  iconColor,
  value,
  label,
  subValue,
}: {
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  value: number | string;
  label: string;
  subValue?: string;
}) {
  return (
    <div className="min-w-0 p-4 sm:p-5 lg:px-6 [&:nth-child(even)]:border-l [&:nth-child(n+3)]:border-t [&:nth-child(n+3)]:border-border [&:nth-child(even)]:border-border md:[&:nth-child(n+3)]:border-t-0 md:[&:not(:first-child)]:border-l md:[&:not(:first-child)]:border-border">
      <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-fg-1">
        {label}
        <span className={iconColor}>{icon}</span>
      </div>
      <div className="my-1 font-display text-4xl font-semibold leading-snug tracking-tight text-fg-0 tabular-nums 2xl:text-[42px]">
        {value}
      </div>
      {subValue ? <p className="text-xs leading-relaxed text-fg-2">{subValue}</p> : null}
    </div>
  );
}

/** 稀有度堆叠条 */
export function RarityStackBar({
  counts,
  prefersReducedMotion,
  className,
}: {
  counts: Pick<RarityCountMap, 4 | 5 | 6>;
  prefersReducedMotion: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const total = counts[6] + counts[5] + counts[4];
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<null | {
    rarity: 4 | 5 | 6;
    count: number;
    pct: number;
    left: number;
  }>(null);

  const segments: Array<{ rarity: 4 | 5 | 6; color: string; label: string; count: number }> = [
    { rarity: 6 as const, color: 'bg-[#d38b43]', label: '6★', count: counts[6] },
    { rarity: 5 as const, color: 'bg-[#c5ab62]', label: '5★', count: counts[5] },
    { rarity: 4 as const, color: 'bg-[#a69ab7]', label: '4★', count: counts[4] },
  ].filter((s) => s.count > 0);

  if (total <= 0 || segments.length === 0) return null;

  const onEnter =
    (seg: { rarity: 4 | 5 | 6; count: number; label: string }) =>
    (e: React.MouseEvent<HTMLDivElement>) => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const wrapRect = wrap.getBoundingClientRect();
      const segRect = e.currentTarget.getBoundingClientRect();
      const left = segRect.left - wrapRect.left + segRect.width / 2;
      const pct = (seg.count / total) * 100;
      setHover({ rarity: seg.rarity, count: seg.count, pct, left });
    };

  return (
    <div
      ref={wrapRef}
      className={`relative ${className ?? ''}`}
      aria-label={t('stats.ui.rarityAria')}
    >
      {hover && (
        <div
          className="
            pointer-events-none absolute -top-8 z-10
            -translate-x-1/2
            whitespace-nowrap rounded-md border border-border px-2 py-1
            text-xs leading-none text-fg-0 shadow-lg
            transition-opacity duration-150
          "
          style={{ left: hover.left, opacity: 1, backgroundColor: 'var(--bg-1)' }}
        >
          {t('stats.ui.rarityTooltip', {
            rarity: hover.rarity,
            count: hover.count,
            pct: hover.pct.toFixed(2),
          })}
        </div>
      )}

      <div className="h-3 rounded-sm overflow-hidden bg-bg-3 flex">
        {segments.map((s) => {
          const pct = (s.count / total) * 100;
          return (
            <div
              key={s.rarity}
              className={[
                'h-full',
                prefersReducedMotion ? '' : 'transition-[width] duration-700',
              ].join(' ')}
              style={{ width: `${pct}%` }}
              onMouseEnter={onEnter(s)}
              onMouseLeave={() => setHover(null)}
              role="presentation"
            >
              <div className={`h-full ${s.color}`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** 池汇总磁贴 */
export function PoolSummaryTile({
  title,
  subtitle,
  metricLeft,
  metricRight,
  counts,
  prefersReducedMotion,
  accentClassName,
}: {
  title: string;
  subtitle: string;
  metricLeft: string;
  metricRight: string;
  counts: Pick<RarityCountMap, 4 | 5 | 6>;
  prefersReducedMotion: boolean;
  accentClassName: string;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-bg-1 p-4">
      <div className="-mx-4 -mt-4 mb-4 flex items-start justify-between gap-3 border-b border-border bg-panel-heading bg-[url('/ui/contours.svg')] bg-right px-4 py-3">
        <div className="min-w-0">
          <div className={`text-sm font-semibold ${accentClassName}`}>{title}</div>
          <div className="mt-0.5 text-xs text-fg-2">{subtitle}</div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-fg-1">
        <span className="truncate">{metricLeft}</span>
        <span className="shrink-0 text-fg-2">{metricRight}</span>
      </div>

      <RarityStackBar
        counts={counts}
        prefersReducedMotion={prefersReducedMotion}
        className="mt-2"
      />
    </div>
  );
}
