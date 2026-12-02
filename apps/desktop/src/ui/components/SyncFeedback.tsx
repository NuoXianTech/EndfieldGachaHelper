import { useTranslation } from 'react-i18next';
import { RefreshCw, Sword, User } from 'lucide-react';
import type { SyncProgress } from '../../hooks/useEndfield';
import { Button } from './Button';
import { StatusNotice } from './StatusNotice';

const POOL_TYPE_LABEL_KEYS: Record<string, string> = {
  E_CharacterGachaPoolType_Rerun: 'sync.poolTypes.characterRerun',
  E_CharacterGachaPoolType_Joint: 'sync.poolTypes.characterJoint',
  E_CharacterGachaPoolType_Special: 'sync.poolTypes.characterSpecial',
  E_CharacterGachaPoolType_Standard: 'sync.poolTypes.characterStandard',
  E_CharacterGachaPoolType_Beginner: 'sync.poolTypes.characterBeginner',
  E_WeaponGachaPoolType_All: 'sync.poolTypes.weaponAll',
  E_WeaponGachaPoolType_Rerun: 'sync.poolTypes.weaponRerun',
};

export function SyncFeedback({
  progress,
  onDismiss,
  onRetry,
}: {
  progress: SyncProgress;
  onDismiss: () => void;
  onRetry: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const poolLabel = (pool: string) => pool.split(',').map(id => {
    const key = id.trim();
    return POOL_TYPE_LABEL_KEYS[key] ? t(POOL_TYPE_LABEL_KEYS[key]) : progress.poolNames?.[key] || key;
  }).join('、');
  const retry = onRetry ? (
    <Button size="sm" variant="secondary" onClick={onRetry} icon={<RefreshCw size={14} />}>
      {t('common.retry')}
    </Button>
  ) : null;

  if (progress.status === 'authenticating' || progress.status === 'fetching_records') {
    const totalPools = progress.totalPools ?? 0;
    const hasProgress = totalPools > 0;
    const percent = hasProgress
      ? Math.min(100, Math.max(0, ((progress.poolIndex ?? 0) / totalPools) * 100))
      : undefined;
    return (
      <StatusNotice
        className="mb-4"
        tone="busy"
        title={t(progress.status === 'authenticating' ? 'sync.authenticating' : 'sync.fetching')}
      >
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
          {progress.category ? (
            <>
              <dt className="text-fg-2">{t('sync.currentCategory')}</dt>
              <dd className="flex items-center justify-end gap-1.5 text-fg-0">
                {progress.category === 'weapon' ? <Sword size={14} /> : <User size={14} />}
                {t(`sync.categories.${progress.category}`)}
              </dd>
            </>
          ) : null}
          {progress.poolType ? (
            <>
              <dt className="text-fg-2">{t('sync.currentPool')}</dt>
              <dd className="text-right text-fg-0 [overflow-wrap:anywhere]">
                {poolLabel(progress.poolType)}
              </dd>
            </>
          ) : null}
          {hasProgress ? (
            <>
              <dt className="text-fg-2">{t('sync.progress')}</dt>
              <dd className="text-right font-semibold tabular-nums text-fg-0">
                {progress.poolIndex ?? 0} / {progress.totalPools}
              </dd>
            </>
          ) : null}
          {progress.recordsFetched !== undefined ? (
            <>
              <dt className="text-fg-2">{t('sync.fetched')}</dt>
              <dd className="text-right font-semibold tabular-nums text-fg-0">
                {progress.recordsFetched}
              </dd>
            </>
          ) : null}
        </dl>
        <div
          role="progressbar"
          aria-label={t('sync.progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 overflow-hidden rounded-xs bg-accent-dark"
        >
          <div
            className={`h-full bg-brand ${hasProgress ? 'transition-[width] duration-300 motion-reduce:transition-none' : 'w-1/3 animate-pulse motion-reduce:animate-none'}`}
            style={percent !== undefined ? { width: `${percent}%` } : undefined}
          />
        </div>
      </StatusNotice>
    );
  }

  if (progress.status === 'done') {
    const unconfirmed = progress.unconfirmedCategories ?? [];
    const incomplete = !!progress.failedPools?.length || unconfirmed.length > 0;
    const missingCounts = progress.missingRerunCounts ?? [];
    return (
      <StatusNotice
        className="mb-4"
        tone={incomplete || missingCounts.length ? 'warning' : 'success'}
        title={t(incomplete ? 'sync.incomplete' : 'sync.success')}
        description={t('sync.successDetail', { count: progress.recordsFetched ?? 0 })}
        onDismiss={onDismiss}
        actions={incomplete || missingCounts.length ? retry : null}
      >
        {progress.failedPools?.length ? (
          <p className="border-l-2 border-brand-ink pl-3 text-sm leading-relaxed text-fg-1 [overflow-wrap:anywhere]">
            {progress.failedPools?.map(poolLabel).join('、')}
          </p>
        ) : null}
        {unconfirmed.length > 0 && (
          <p className="text-sm text-fg-1">{t('sync.unconfirmedDiscovery', {
            categories: unconfirmed.map(category => t(`sync.categories.${category}`)).join(' / '),
          })}</p>
        )}
        {missingCounts.length > 0 && (
          <p className="text-sm text-fg-1">{t('sync.rerunCountsUnavailable', {
            categories: missingCounts.map(category => t(`sync.categories.${category}`)).join(' / '),
          })}</p>
        )}
        {progress.charRecordsFetched !== undefined ||
        progress.weaponRecordsFetched !== undefined ? (
          <dl className="grid grid-cols-2 divide-x divide-border">
            {[
              { key: 'charRecords', count: progress.charRecordsFetched ?? 0, Icon: User },
              { key: 'weaponRecords', count: progress.weaponRecordsFetched ?? 0, Icon: Sword },
            ].map(({ key, count, Icon }) => (
              <div key={key} className="min-w-0 first:pr-4 last:pl-4">
                <dt className="flex items-center gap-1.5 text-xs text-fg-2">
                  <Icon size={14} />
                  {t(`sync.${key}`)}
                </dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums text-fg-0">{count}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </StatusNotice>
    );
  }

  if (progress.status === 'error') {
    return (
      <StatusNotice
        className="mb-4"
        tone="error"
        title={t('sync.error')}
        description={progress.error ?? ''}
        onDismiss={onDismiss}
        actions={retry}
      />
    );
  }

  if (progress.status === 'cancelled') {
    return (
      <StatusNotice
        className="mb-4"
        title={t('sync.cancelled')}
        description={t('sync.cancelledDesc')}
        onDismiss={onDismiss}
      />
    );
  }

  return null;
}
