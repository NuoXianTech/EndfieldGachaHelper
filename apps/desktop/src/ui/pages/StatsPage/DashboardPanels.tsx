import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  ArrowUpRight,
  BarChart3,
  Database,
  Download,
  Star,
  UserPlus,
} from 'lucide-react';
import type { UnifiedGachaRecord } from '../../../lib/storage';
import { formatDateShort, parseDate } from '../../../lib/dateUtils';
import { CharacterAvatar, WeaponAvatar } from '../../components';
import type { TimelineEntry } from './timeline';
import { ArchiveMark } from '../../components/ArchiveMark';
import journeyStyles from './SixStarJourney.module.css';

const rarityStyles: Record<number, { fill: string; stroke: string; text: string }> = {
  6: { fill: 'bg-[#d38b43]', stroke: 'stroke-[#d38b43]', text: 'text-[#b77d3b]' },
  5: { fill: 'bg-[#c5ab62]', stroke: 'stroke-[#c5ab62]', text: 'text-[#9e833d]' },
  4: { fill: 'bg-[#a69ab7]', stroke: 'stroke-[#a69ab7]', text: 'text-[#9480a8]' },
  3: { fill: 'bg-[#909ca6]', stroke: 'stroke-[#909ca6]', text: 'text-[#758c9e]' },
};

function SectionHeading({
  id,
  title,
  description,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border bg-panel-heading bg-[url('/ui/contours.svg')] bg-right bg-no-repeat px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <h2
          id={id}
          className="flex items-center gap-2 text-base font-bold leading-normal text-fg-0"
        >
          <ArchiveMark className="size-5 shrink-0 text-fg-1" />
          {title}
        </h2>
        {description ? (
          <p className="mt-1 text-xs leading-relaxed text-fg-1">{description}</p>
        ) : null}
      </div>
      {children}
    </div>
  );
}
function RecordsLink({ to = '/records' }: { to?: string }) {
  const { t } = useTranslation();
  return (
    <Link
      className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-fg-2 hover:text-fg-0 hover:underline hover:underline-offset-4"
      to={to}
    >
      {t('workspace.allRecords')}
      <ArrowUpRight size={14} />
    </Link>
  );
}
export function RecordAvatar({ record }: { record: UnifiedGachaRecord }) {
  return record.category === 'weapon' ? (
    <WeaponAvatar
      weaponId={record.weaponId}
      rarity={record.rarity}
      size="md"
      isEmpty={!record.weaponId}
    />
  ) : (
    <CharacterAvatar
      charId={record.charId}
      rarity={record.rarity}
      size="md"
      isEmpty={!record.charId}
    />
  );
}
export function SixStarJourney({ entries }: { entries: TimelineEntry[] }) {
  const { t } = useTranslation();
  const visible = entries.slice(-6);
  const byDate = new Map<string, { timestamp: string; count: number }>();
  for (const entry of visible) {
    const date = formatDateShort(entry.record.gachaTs);
    const group = byDate.get(date);
    if (group) group.count += 1;
    else byDate.set(date, { timestamp: entry.record.gachaTs, count: 1 });
  }
  const days = Array.from(byDate, ([date, group]) => ({ date, ...group }));
  const maximum = Math.max(80, ...visible.map((item) => Math.ceil((item.pulls ?? 0) / 20) * 20));
  const points = visible.map((entry, i) => ({
    entry,
    x: ((i + 0.5) / visible.length) * 100,
    y: 78 - ((entry.pulls ?? 0) / maximum) * 54,
  }));
  const line = points.map((point) => `${point.x * 7},${point.y * 2}`).join(' ');
  return (
    <section
      className="min-w-0 overflow-hidden rounded-lg border border-border bg-bg-1"
      aria-labelledby="journey-title"
    >
      <SectionHeading
        id="journey-title"
        title={t('workspace.journey')}
        description={t('workspace.journeyHint')}
      >
        <RecordsLink to="/records?rarity=6" />
      </SectionHeading>
      {visible.length ? (
        <div className="px-4 sm:px-5">
          <div className="mt-5 text-xs text-fg-2">{t('workspace.interval')}</div>
          <div className={`mt-2.5 pb-3 ${journeyStyles.chart}`}>
            <div className="pl-5">
              <div className="relative h-60 2xl:h-64">
                {[maximum, maximum / 2, 0].map((value) => (
                  <span
                    key={value}
                    className="absolute -left-5 -translate-y-1/2 text-xs text-fg-2"
                    style={{ top: `${78 - (value / maximum) * 54}%` }}
                    aria-hidden="true"
                  >
                    {value}
                  </span>
                ))}
                <div
                  className="absolute inset-x-0 bottom-[22%] top-[24%] flex flex-col justify-between [&>i]:w-full [&>i]:border-t [&>i]:border-dashed [&>i]:border-border"
                  aria-hidden="true"
                >
                  <i />
                  <i />
                  <i />
                </div>
                <svg
                  className="absolute inset-0 size-full overflow-visible"
                  viewBox="0 0 700 200"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <polyline
                    points={line}
                    fill="none"
                    stroke="var(--chart-line)"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {points.map(({ entry, x, y }) => (
                  <Link
                    key={entry.record.recordUid}
                    className={`absolute z-1 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center no-underline [&>div]:outline-2 [&>div]:outline-bg-1 hover:[&>div]:outline-fg-2 ${journeyStyles.point}`}
                    style={{ left: `${x}%`, top: `${y}%`, width: `${100 / visible.length}%` }}
                    to={`/records?rarity=6&search=${encodeURIComponent(entry.record.itemName)}`}
                    aria-label={t('workspace.viewRecord', { name: entry.record.itemName })}
                    title={entry.record.itemName}
                  >
                    <span
                      className={`absolute bottom-[calc(100%+5px)] whitespace-nowrap rounded-sm bg-bg-1 px-1 font-display text-lg font-medium text-fg-0 ${journeyStyles.pulls}`}
                    >
                      {entry.pulls ?? t('workspace.free')}
                      {entry.pulls !== null ? (
                        <small className="ml-1 font-sans text-xs font-normal text-fg-2">
                          {t('stats.pulls')}
                        </small>
                      ) : null}
                    </span>
                    <RecordAvatar record={entry.record} />
                    <span
                      className="absolute top-[calc(100%+5px)] truncate rounded-sm bg-bg-1 px-1 text-center text-xs text-fg-1"
                      style={{ maxWidth: 'min(5rem, calc(100% - 8px))' }}
                    >
                      {entry.record.itemName}
                    </span>
                  </Link>
                ))}
              </div>
              <div
                className="grid items-start"
                style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}
              >
                {days.map((day) => (
                  <div
                    key={day.date}
                    className="min-w-0 px-1"
                    style={{ gridColumn: `span ${day.count}` }}
                  >
                    <div
                      className="mb-2 h-1.5 rounded-b-sm border-x border-b border-border"
                      aria-hidden="true"
                    />
                    <time
                      className="block whitespace-nowrap text-center text-xs text-fg-2"
                      dateTime={parseDate(day.timestamp)?.toISOString()}
                      aria-label={day.date}
                      title={day.date}
                    >
                      <span className={journeyStyles.fullDate}>{day.date}</span>
                      <span className={journeyStyles.compactDate} aria-hidden="true">
                        <span>{parseDate(day.timestamp)?.getFullYear()}</span>
                        <span>
                          {parseDate(day.timestamp)?.toLocaleDateString(undefined, {
                            month: '2-digit',
                            day: '2-digit',
                          }) ?? '-'}
                        </span>
                      </span>
                    </time>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <p className="border-t border-border py-3 text-xs leading-relaxed text-fg-2">
            {t('workspace.journeyNote')}
          </p>
        </div>
      ) : (
        <div className="py-16 text-center text-fg-2">
          <Star size={30} className="mx-auto mb-4" />
          <p className="text-xs">{t('stats.no6Star')}</p>
        </div>
      )}
    </section>
  );
}
export function RarityDistribution({ records }: { records: UnifiedGachaRecord[] }) {
  const { t } = useTranslation();
  const counts = [6, 5, 4, 3].map((rarity) => ({
    rarity,
    count: records.filter((record) => record.rarity === rarity).length,
  }));
  let offset = 0;
  return (
    <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-bg-1">
      <SectionHeading title={t('stats.rarityDist')}>
        <span className="text-xs text-fg-2">
          {records.length} {t('stats.pulls')}
        </span>
      </SectionHeading>
      <div className="p-5 max-sm:flex max-sm:items-center max-sm:gap-6">
        <div className="relative mx-auto mb-4 size-32 shrink-0 max-sm:m-0 max-sm:size-28 2xl:size-36">
          <svg
            className="size-full"
            viewBox="0 0 120 120"
            role="img"
            aria-label={t('stats.rarityDist')}
          >
            <circle cx="60" cy="60" r="46" fill="none" stroke="var(--bg-3)" strokeWidth="13" />
            {counts
              .filter((item) => item.count)
              .map(({ rarity, count }) => {
                const percent = (count / records.length) * 100;
                const start = offset;
                offset += percent;
                return (
                  <circle
                    key={rarity}
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    className={rarityStyles[rarity]?.stroke}
                    strokeWidth="13"
                    pathLength="100"
                    strokeDasharray={`${percent} ${100 - percent}`}
                    strokeDashoffset={-start}
                    transform="rotate(-90 60 60)"
                  >
                    <title>
                      {rarity}★: {count}
                    </title>
                  </circle>
                );
              })}
          </svg>
          <span className="absolute inset-0 flex flex-col items-center justify-center">
            <strong className="font-display text-2xl font-semibold text-fg-0">
              {records.length}
            </strong>
            <small className="mt-1 text-xs text-fg-2">{t('stats.totalPulls')}</small>
          </span>
        </div>
        <div className="grid flex-1 gap-3">
          {counts
            .filter((item) => item.rarity !== 3 || item.count > 0)
            .map(({ rarity, count }) => (
              <div className="flex items-center gap-3 text-xs" key={rarity}>
                <span className="flex flex-1 items-center gap-2 text-fg-1">
                  <i className={`size-1.5 ${rarityStyles[rarity]?.fill ?? 'bg-fg-2'}`} />
                  {rarity}★
                </span>
                <strong className="font-medium text-fg-0">{count}</strong>
                <small className="min-w-11 text-right text-xs text-fg-2">
                  {records.length ? ((count / records.length) * 100).toFixed(1) : '0.0'}%
                </small>
              </div>
            ))}
        </div>
      </div>
    </section>
  );
}
export function RecentRecords({ records }: { records: UnifiedGachaRecord[] }) {
  const { t } = useTranslation();
  return (
    <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-bg-1">
      <SectionHeading title={t('workspace.recent')} description={t('workspace.recentHint')}>
        <RecordsLink />
      </SectionHeading>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse whitespace-nowrap text-left text-xs [&_th]:border-y [&_th]:border-border [&_th]:bg-bg-2 [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-xs [&_th]:font-normal [&_th]:text-fg-2 [&_td]:border-b [&_td]:border-border [&_td]:px-3 [&_td]:py-2.5 [&_td]:text-fg-1 [&_tr:last-child_td]:border-0 [&_:is(th,td):first-child]:pl-5 max-xl:[&_:is(th,td):last-child]:hidden">
          <thead>
            <tr>
              <th>{t('records.colName')}</th>
              <th>{t('records.colRarity')}</th>
              <th>{t('records.colPool')}</th>
              <th>{t('records.colTime')}</th>
            </tr>
          </thead>
          <tbody>
            {records.slice(0, 4).map((record) => (
              <tr key={record.recordUid}>
                <td>
                  <Link
                    className="flex items-center gap-2.5 text-fg-0 no-underline [&>div]:h-8 [&>div]:w-8"
                    to={`/records?search=${encodeURIComponent(record.itemName)}`}
                  >
                    <RecordAvatar record={record} />
                    <span>{record.itemName}</span>
                  </Link>
                </td>
                <td>
                  <span
                    className={rarityStyles[record.rarity]?.text}
                    aria-label={`${record.rarity}★`}
                  >
                    {'✦'.repeat(record.rarity)}
                  </span>
                </td>
                <td className="max-w-40 truncate max-sm:max-w-24" title={record.poolName}>
                  {record.poolName}
                </td>
                <td className="text-xs text-fg-2">{formatDateShort(record.gachaTs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function ArchiveEmpty({ hasAccount }: { hasAccount: boolean }) {
  const { t } = useTranslation();
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-bg-1 px-6 pb-8 pt-10 text-center max-sm:px-4 max-sm:pt-8">
      <div className="relative mx-auto mb-5 grid size-20 place-items-center rounded-sm border border-border bg-panel-heading bg-[url('/ui/contours.svg')] after:absolute after:bottom-3 after:right-3 after:h-1 after:w-5 after:bg-brand">
        <Database size={36} strokeWidth={1.7} />
      </div>
      <h2 className="text-2xl font-extrabold">
        {t(hasAccount ? 'workspace.emptyData' : 'workspace.gettingStarted')}
      </h2>
      <p className="mx-auto mt-3 max-w-110 text-xs leading-relaxed text-fg-2">
        {t(hasAccount ? 'workspace.emptyDataHint' : 'workspace.gettingStartedHint')}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          className="flex items-center gap-2 bg-brand px-5 py-3 text-xs font-semibold text-black"
          to={hasAccount ? '/sync' : '/account'}
        >
          {hasAccount ? <Download size={17} /> : <UserPlus size={17} />}{' '}
          {t(hasAccount ? 'workspace.fetch' : 'workspace.firstStep')}
        </Link>
        <Link
          className="border border-border px-5 py-3 text-xs text-fg-1"
          to="/settings#data-management"
        >
          {t('workspace.transfer')}
        </Link>
      </div>
      <ol className="mx-auto mt-12 grid max-w-190 list-none grid-cols-3 gap-5 border-t border-border pt-8 text-xs text-fg-2 [&>li]:flex [&>li]:items-center [&>li]:justify-center [&>li]:gap-3 [&_svg]:shrink-0 max-sm:mt-9 max-sm:gap-2 max-sm:text-xs max-sm:[&>li]:flex-col">
        <li>
          <UserPlus size={20} />
          <span>{t('workspace.firstStep')}</span>
        </li>
        <li>
          <Download size={20} />
          <span>{t('workspace.secondStep')}</span>
        </li>
        <li>
          <BarChart3 size={20} />
          <span>{t('workspace.thirdStep')}</span>
        </li>
      </ol>
    </section>
  );
}

export function PitySpotlight({ count, onDetails }: { count: number; onDetails: () => void }) {
  const { t } = useTranslation();
  return (
    <aside className="relative overflow-hidden rounded-lg border border-[#444] bg-[#292929] bg-[url('/ui/contours.svg')] bg-right-top bg-no-repeat p-5 text-gray-200 [&_:focus-visible]:outline-brand">
      <div className="flex items-center gap-2 border-b border-white/15 pb-3 text-xs text-gray-300">
        <ArchiveMark className="size-5 text-brand" />
        {t('workspace.trackedPool')}
      </div>
      <h2 className="mb-2 mt-5 text-xl font-bold text-white">{t('stats.ui.sharedPityTitle')}</h2>
      <p className="text-xs leading-relaxed text-gray-400">{t('workspace.sharedHint')}</p>
      <div className="mt-7 flex items-baseline justify-between gap-4 text-xs text-gray-400">
        <span>{t('workspace.sharedPity')}</span>
        <strong className="font-display text-4xl font-medium text-brand">
          {count}
          <small className="ml-1.5 font-sans text-xs text-gray-400">{t('stats.pulls')}</small>
        </strong>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden bg-[#555]">
        <span
          className="block h-full bg-brand"
          style={{ width: `${Math.min((count / 80) * 100, 100)}%` }}
        />
      </div>
      <div className="mt-2 text-right text-xs text-gray-400">{t('workspace.pityMax')}</div>
      <button
        className="mt-6 flex w-full items-center justify-between border-t border-white/20 pt-4 text-xs text-gray-300 hover:text-brand"
        onClick={onDetails}
      >
        {t('workspace.poolDetails')}
        <ChevronRight size={15} />
      </button>
    </aside>
  );
}
