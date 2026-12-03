import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Archive, User, Sword } from 'lucide-react';
import { Card, CardHeader, CardContent } from '../../components';
import { PageLoading } from '../../components/PageLoading';
import { ArchiveEmpty } from '../StatsPage/DashboardPanels';
import {
  FiveStarSwitch,
  SharedSpecialPityCard,
  WeaponPoolCard,
  PoolGroupCard,
  FixedPoolCard,
} from '../StatsPage/PoolCards';
import { POOL_TAB_LABEL_KEYS, type PoolTab } from '../StatsPage/types';
import { usePoolStatsData } from '../StatsPage/usePoolStatsData';

const tabs: readonly PoolTab[] = ['special', 'other', 'weapon', 'standard', 'beginner'];

export function PoolArchivePage() {
  const { t } = useTranslation();
  const {
    activeAccount,
    allRecords,
    poolGroupedData,
    specialSharedPityStatus,
    loading,
    poolsLoading,
  } = usePoolStatsData();
  const [selectedTab, setSelectedTab] = useState<PoolTab>('special');
  const [showFiveStars, setShowFiveStars] = useState(false);
  const activePoolTab =
    selectedTab === 'other' && !poolGroupedData.other.length ? 'special' : selectedTab;

  if (loading) return <PageLoading />;
  if (!activeAccount) return <ArchiveEmpty hasAccount={false} />;
  if (!allRecords.length) return <ArchiveEmpty hasAccount />;
  if (poolsLoading) return <PageLoading />;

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
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="hidden size-10 items-center justify-center bg-bg-2 text-fg-1 sm:flex">
              <Archive size={20} className="text-fg-1" />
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
                onClick={() => setSelectedTab(tab)}
              >
                {t(POOL_TAB_LABEL_KEYS[tab])}
                <span className="ml-1.5 text-xs text-fg-2">({getTabCount(tab)})</span>
              </button>
            ))}
        </div>

        {/* 卡池详情 */}
        <div className="min-h-56 min-w-0">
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
                  {poolGroupedData.special.map((group, index) => (
                    <PoolGroupCard
                      key={group.poolId}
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
              {poolGroupedData.other.map((group, index) => (
                <PoolGroupCard
                  key={group.poolId}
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
                poolGroupedData.weapon.map((group, index) => (
                  <WeaponPoolCard
                    key={group.poolId}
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
  );
}

export default PoolArchivePage;
