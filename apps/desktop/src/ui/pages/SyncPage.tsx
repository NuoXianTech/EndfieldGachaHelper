/**
 * 同步页面
 * 拉取抽卡记录（角色 + 武器）
 */

import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Download, Loader2, User, Database, Clock, Sword } from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Badge } from '../components';
import { StatusNotice } from '../components/StatusNotice';
import { SyncFeedback } from '../components/SyncFeedback';
import { useGachaSync, useAccounts, useGachaRecordsData } from '../../hooks/useEndfield';
import { parseAccountKey } from '../../lib/storage';
import { formatDateShort } from '../../lib/dateUtils';

export function SyncPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { progress, syncRecords, reset } = useGachaSync();
  const { activeUid, activeAccount } = useAccounts();
  const { gachaRecords, weaponRecords, loading: recordsLoading } = useGachaRecordsData(activeUid);
  // 使用从 hook 获取的记录
  const existingCharRecords = gachaRecords;
  const existingWeaponRecords = weaponRecords;
  const totalRecords = existingCharRecords.length + existingWeaponRecords.length;

  const handleSync = useCallback(async () => {
    if (!activeUid) {
      void navigate('/account');
      return;
    }

    try {
      await syncRecords(activeUid);
    } catch {
      // Error handled by hook
    }
  }, [activeUid, syncRecords, navigate]);

  const isLoading = progress.status === 'authenticating' || progress.status === 'fetching_records';

  return (
    <div className="space-y-4">
      {/* 同步状态卡片 */}
      <Card>
        <CardHeader accent>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <RefreshCw size={20} className="text-brand-ink" />
            </div>
            <div>
              <h2 className="text-base font-bold">{t('sync.title')}</h2>
              <p className="text-sm text-fg-1">{t('sync.desc')}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* 当前账号 */}
          {activeAccount ? (
            <div className="flex items-center gap-3 p-4 rounded-md bg-bg-2 mb-4">
              <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center text-brand-ink font-bold">
                {activeAccount.roles[0]?.nickName?.charAt(0) || 'U'}
              </div>
              <div className="flex-1">
                <div className="font-medium text-fg-0">
                  {activeAccount.roles[0]?.nickName ||
                    `UID: ${activeAccount.roles[0]?.roleId || parseAccountKey(activeAccount.uid)?.roleId || activeAccount.uid}`}
                </div>
                <div className="text-sm text-fg-1">
                  {activeAccount.channelName} · UID:{' '}
                  {activeAccount.roles[0]?.roleId ||
                    parseAccountKey(activeAccount.uid)?.roleId ||
                    activeAccount.uid}
                </div>
              </div>
              <Badge variant="brand">{t('sync.currentAccount')}</Badge>
            </div>
          ) : (
            <StatusNotice
              className="mb-4"
              tone="warning"
              title={t('sync.noAccount')}
              description={t('sync.noAccountHint')}
              actions={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void navigate('/account')}
                  icon={<User size={16} />}
                >
                  {t('sync.goAddAccount')}
                </Button>
              }
            />
          )}

          <SyncFeedback
            progress={progress}
            onDismiss={reset}
            onRetry={activeAccount ? () => void handleSync() : undefined}
          />

          {/* 同步按钮 */}
          <div className="flex gap-3">
            <Button
              variant="accent"
              onClick={() => {
                void handleSync();
              }}
              loading={isLoading}
              disabled={!activeAccount}
              icon={<Download size={18} />}
              className="flex-1"
            >
              {t('sync.startSync')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 本地数据统计 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <Database size={20} className="text-purple-700 dark:text-purple-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold">{t('sync.localData')}</h2>
              <p className="text-sm text-fg-1">{t('sync.localDataDesc')}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {recordsLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={24} className="text-brand-ink animate-spin" />
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {/* 总记录数 */}
              <div className="p-4 rounded-md bg-bg-2 text-center">
                <div className="text-3xl font-bold text-brand-ink">{totalRecords}</div>
                <div className="text-sm text-fg-1 mt-1">{t('sync.totalRecords')}</div>
              </div>
              {/* 角色记录数 */}
              <div className="p-4 rounded-md bg-bg-2 text-center">
                <div className="text-2xl font-bold text-blue-700 dark:text-blue-400 flex items-center justify-center gap-1">
                  <User size={20} />
                  {existingCharRecords.length}
                </div>
                <div className="text-sm text-fg-1 mt-1">{t('sync.charRecords')}</div>
              </div>
              {/* 武器记录数 */}
              <div className="p-4 rounded-md bg-bg-2 text-center">
                <div className="text-2xl font-bold text-orange-400 flex items-center justify-center gap-1">
                  <Sword size={20} />
                  {existingWeaponRecords.length}
                </div>
                <div className="text-sm text-fg-1 mt-1">{t('sync.weaponRecords')}</div>
              </div>
              {/* 最后同步时间 */}
              <div className="p-4 rounded-md bg-bg-2 text-center">
                <div className="text-xl font-bold text-fg-0">
                  {totalRecords > 0
                    ? formatDateShort(
                        Math.max(
                          existingCharRecords[0]?.fetchedAt || 0,
                          existingWeaponRecords[0]?.fetchedAt || 0,
                        ),
                      )
                    : '-'}
                </div>
                <div className="text-sm text-fg-1 mt-1 flex items-center justify-center gap-1">
                  <Clock size={14} />
                  {t('sync.lastSync')}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default SyncPage;
