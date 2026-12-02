import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { GachaCategory } from '@efgachahelper/shared';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { subscribeStorageChange } from '../../../lib/storage/events';
import { readRerunCounts } from '../../../lib/rerunCounts';
import { Card, CardContent, CardHeader } from '../../components';

export function RerunCountsPanel({ uid, category }: { uid: string; category: GachaCategory | 'all' }) {
  const { t, i18n } = useTranslation();
  const load = useCallback(() => readRerunCounts(uid), [uid]);
  const { data, refresh } = useAsyncResource(uid, load);
  useEffect(() => subscribeStorageChange(change => {
    if (change.keys?.includes('rerunCounts')) void refresh();
  }), [refresh]);
  const rows = data?.filter(row => category === 'all' || row.category === category);
  if (!rows?.length) return null;
  return (
    <Card>
      <CardHeader><h2 className="font-semibold text-fg-0">{t('stats.ui.rerunCountsTitle')}</h2></CardHeader>
      <CardContent>
        <dl className="divide-y divide-border">
          {rows.map(row => (
            <div key={`${row.category}:${row.poolId}`} className="flex items-center justify-between gap-3 py-2">
              <dt>{row.poolName} <span className="text-xs text-fg-2">{t(`sync.categories.${row.category}`)}</span></dt>
              <dd className="text-right">
                <strong className="tabular-nums">{t('stats.ui.rerunPulls', { count: row.totalPullCount })}</strong>
                <div className="text-xs text-fg-2">{t('stats.ui.rerunCountsUpdated', { date: new Date(row.fetchedAt).toLocaleString(i18n.language) })}</div>
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
