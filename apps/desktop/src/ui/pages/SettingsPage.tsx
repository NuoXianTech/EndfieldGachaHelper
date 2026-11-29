/**
 * 设置页面
 */

import { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import {
  Download,
  Upload,
  Trash2,
  FileJson,
  FileSpreadsheet,
  Info,
  Languages,
  Monitor,
  RotateCcw,
} from 'lucide-react';
import { Card, CardHeader, CardContent, Button, ConfirmDialog } from '../components';
import { Select } from '../components/Select';
import { ResultNotice, type ResultMessage } from '../components/ResultNotice';
import { useAccounts, useGachaRecordsData } from '../../hooks/useEndfield';
import { markForceFullDownload } from '../../hooks/useSync';
import {
  exportData,
  importData,
  exportAllRecordsToCSV,
  importRecordsFromCSV,
  clearGachaRecords,
  clearWeaponRecords,
  getCloseBehavior,
  clearCloseBehavior,
  getGachaRecords,
  getWeaponRecords,
  type ExportData,
  type CloseBehavior,
} from '../../lib/storage';

/** 支持的语言列表 */
const LANGUAGES = [
  { code: 'zh-CN', name: '简体中文', flag: '🇨🇳' },
  { code: 'en-US', name: 'English', flag: '🇺🇸' },
  { code: 'ja-JP', name: '日本語', flag: '🇯🇵' },
] as const;

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#data-management')
      document.getElementById('data-management')?.scrollIntoView({ block: 'start' });
  }, [hash]);
  const { activeUid, activeAccount, accounts } = useAccounts();
  const { gachaRecords, weaponRecords } = useGachaRecordsData(activeUid);
  const [message, setMessage] = useState<ResultMessage | null>(null);
  const [exporting, setExporting] = useState<'json' | 'csv' | null>(null);

  // 总记录数（异步加载）
  const [totalCharRecords, setTotalCharRecords] = useState(0);
  const [totalWeaponRecords, setTotalWeaponRecords] = useState(0);

  // 加载总记录数
  useEffect(() => {
    const loadTotalRecords = async () => {
      try {
        const allChar = await getGachaRecords();
        const allWeapon = await getWeaponRecords();
        setTotalCharRecords(allChar.length);
        setTotalWeaponRecords(allWeapon.length);
      } catch (e) {
        console.error('Failed to load total records:', e);
      }
    };
    void loadTotalRecords();
  }, [gachaRecords, weaponRecords]); // 当记录变化时重新加载

  // 清除记录确认弹窗
  const [clearDialogOpen, setClearDialogOpen] = useState(false);

  // 窗口关闭行为
  const [closeBehavior, setCloseBehaviorState] = useState<CloseBehavior | null>(() =>
    getCloseBehavior(),
  );

  // 重置关闭行为
  const handleResetCloseBehavior = useCallback(() => {
    clearCloseBehavior();
    setCloseBehaviorState(null);
    setMessage({ type: 'success', text: t('windowBehavior.resetSuccess') });
  }, [t]);

  // 切换语言
  const handleLanguageChange = useCallback(
    (langCode: string) => {
      void i18n.changeLanguage(langCode);
    },
    [i18n],
  );

  // 获取当前语言信息
  const currentLang = LANGUAGES.find((l) => l.code === i18n.language) || LANGUAGES[0];

  // JSON 导出
  const handleExportJSON = useCallback(() => {
    void (async () => {
      setMessage(null);
      setExporting('json');
      try {
        const data = await exportData();
        const fileName = `EndfieldGachaHelper-${new Date().toISOString().split('T')[0]}.endfieldgacha.json`;

        // 使用 Tauri 对话框选择保存位置
        const filePath = await save({
          defaultPath: fileName,
          filters: [{ name: 'JSON', extensions: ['json', 'endfieldgacha.json'] }],
        });

        if (filePath) {
          await writeTextFile(filePath, JSON.stringify(data, null, 2));
          setMessage({
            type: 'success',
            text: t('settings.exportSuccess'),
            filePath,
          });
        }
      } catch (err) {
        console.error('导出失败:', err);
        setMessage({ type: 'error', text: t('settings.exportError') });
      } finally {
        setExporting(null);
      }
    })();
  }, [t]);

  // CSV 导出
  const handleExportCSV = useCallback(() => {
    void (async () => {
      setMessage(null);
      setExporting('csv');
      try {
        const csvContent = await exportAllRecordsToCSV();
        const fileName = `EndfieldGachaHelper-${new Date().toISOString().split('T')[0]}.csv`;

        // 使用 Tauri 对话框选择保存位置
        const filePath = await save({
          defaultPath: fileName,
          filters: [{ name: 'CSV', extensions: ['csv'] }],
        });

        if (filePath) {
          // 添加 BOM 以支持 Excel 正确识别 UTF-8
          const bom = '\uFEFF';
          await writeTextFile(filePath, bom + csvContent);
          setMessage({
            type: 'success',
            text: t('settings.csvExportSuccess'),
            filePath,
          });
        }
      } catch (err) {
        console.error('CSV 导出失败:', err);
        setMessage({ type: 'error', text: t('settings.exportError') });
      } finally {
        setExporting(null);
      }
    })();
  }, [t]);

  const handleOpenFolder = useCallback((filePath: string) => revealItemInDir(filePath), []);

  // JSON 导入
  const handleImportJSON = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.endfieldgacha.json';

    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      try {
        const text = await file.text();
        const data = JSON.parse(text) as ExportData;
        const result = await importData(data);

        setMessage({
          type: 'success',
          text: t('settings.importSuccess', {
            accounts: result.accounts,
            records: result.charRecords + result.weaponRecords,
          }),
        });
      } catch {
        setMessage({ type: 'error', text: t('settings.importError') });
      }
    };

    input.click();
  }, [t]);

  // CSV 导入
  const handleImportCSV = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv';

    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      try {
        const text = await file.text();
        const result = await importRecordsFromCSV(text);

        if (result.errors.length > 0) {
          setMessage({
            type: 'error',
            text: result.errors.join('；'),
          });
        } else {
          setMessage({
            type: 'success',
            text: t('settings.csvImportSuccess', {
              charRecords: result.charRecords,
              weaponRecords: result.weaponRecords,
            }),
          });
        }
      } catch {
        setMessage({ type: 'error', text: t('settings.importError') });
      }
    };

    input.click();
  }, [t]);

  const handleClearRecords = useCallback(() => {
    if (!activeUid) return;
    setClearDialogOpen(true);
  }, [activeUid]);

  const charRecordCount = gachaRecords.length;
  const weaponRecordCount = weaponRecords.length;
  const recordCount = charRecordCount + weaponRecordCount;

  return (
    <div className="space-y-4">
      <ConfirmDialog
        open={clearDialogOpen}
        title={t('settings.clearCurrentTitle')}
        description={t('settings.confirmClear')}
        confirmText={t('common.confirm')}
        cancelText={t('common.cancel')}
        danger
        icon={<Trash2 size={18} />}
        onCancel={() => setClearDialogOpen(false)}
        onConfirm={() => {
          if (!activeUid) return;
          void (async () => {
            await clearGachaRecords(activeUid);
            await clearWeaponRecords(activeUid);
            // 下一次云同步对该 uid 强制全量下载，避免 since 增量过滤导致下载为 0
            markForceFullDownload(activeUid);
            setClearDialogOpen(false);
            setMessage({ type: 'success', text: t('settings.clearSuccess') });
          })();
        }}
      />

      {message ? (
        <ResultNotice
          key={`${message.type}:${message.text}:${message.filePath ?? ''}`}
          message={message}
          onDismiss={() => setMessage(null)}
          onOpenFolder={handleOpenFolder}
        />
      ) : null}

      {/* JSON 数据导出导入 */}
      <Card id="data-management">
        <CardHeader accent>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <FileJson size={20} className="text-brand-ink" />
            </div>
            <div>
              <h2 className="text-base font-bold">{t('settings.dataTitle')}</h2>
              <p className="text-sm text-fg-1">{t('settings.dataDesc')}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {/* 数据概览 */}
            <div className="grid grid-cols-3 gap-4">
              <div className="p-4 rounded-md bg-bg-2">
                <div className="text-2xl font-bold text-brand-ink">{accounts.length}</div>
                <div className="text-sm text-fg-1">{t('settings.totalAccounts')}</div>
              </div>
              <div className="p-4 rounded-md bg-bg-2">
                <div className="text-2xl font-bold text-fg-0">{totalCharRecords}</div>
                <div className="text-sm text-fg-1">{t('settings.charRecords')}</div>
              </div>
              <div className="p-4 rounded-md bg-bg-2">
                <div className="text-2xl font-bold text-fg-0">{totalWeaponRecords}</div>
                <div className="text-sm text-fg-1">{t('settings.weaponRecords')}</div>
              </div>
            </div>

            {/* JSON 导出导入按钮 */}
            <div className="space-y-2">
              <div className="text-sm font-medium text-fg-0 flex items-center gap-2">
                <FileJson size={16} className="text-brand-ink" />
                JSON {t('settings.format')}
              </div>
              <div className="flex gap-3">
                <Button
                  variant="primary"
                  onClick={handleExportJSON}
                  loading={exporting === 'json'}
                  disabled={exporting !== null}
                  icon={<Download size={18} />}
                  className="flex-1"
                >
                  {t('settings.exportJSON')}
                </Button>
                <Button
                  variant="secondary"
                  onClick={handleImportJSON}
                  icon={<Upload size={18} />}
                  className="flex-1"
                >
                  {t('settings.importJSON')}
                </Button>
              </div>
            </div>

            {/* CSV 导出导入按钮 */}
            <div className="space-y-2">
              <div className="text-sm font-medium text-fg-0 flex items-center gap-2">
                <FileSpreadsheet size={16} className="text-green-500" />
                CSV {t('settings.format')}
              </div>
              <div className="flex gap-3">
                <Button
                  variant="primary"
                  onClick={handleExportCSV}
                  loading={exporting === 'csv'}
                  disabled={exporting !== null}
                  icon={<Download size={18} />}
                  className="flex-1"
                >
                  {t('settings.exportCSV')}
                </Button>
                <Button
                  variant="secondary"
                  onClick={handleImportCSV}
                  icon={<Upload size={18} />}
                  className="flex-1"
                >
                  {t('settings.importCSV')}
                </Button>
              </div>
            </div>

            {/* 说明 */}
            <div className="flex items-start gap-2 p-3 rounded-md bg-bg-2 text-sm text-fg-1">
              <Info size={16} className="shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div>{t('settings.dataInfo')}</div>
                <div>{t('settings.csvInfo')}</div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 危险操作 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm bg-red-500/20 flex items-center justify-center">
              <Trash2 size={20} className="text-red-700 dark:text-red-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-red-700 dark:text-red-400">
                {t('settings.dangerZone')}
              </h2>
              <p className="text-sm text-fg-1">{t('settings.dangerDesc')}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {activeAccount && (
              <div className="flex items-center justify-between p-4 rounded-md border border-red-500/30 bg-red-500/5">
                <div>
                  <div className="font-medium">{t('settings.clearCurrentTitle')}</div>
                  <div className="text-sm text-fg-2">
                    {t('settings.clearCurrentDesc', {
                      name: activeAccount.roles[0]?.nickName || activeAccount.uid,
                      count: recordCount,
                    })}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  onClick={handleClearRecords}
                  disabled={recordCount === 0}
                  className="text-red-700 dark:text-red-400 hover:bg-red-500/10"
                  icon={<Trash2 size={18} />}
                >
                  {t('settings.clearRecords')}
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 语言设置 */}
      <Card className="relative overflow-visible">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <Languages size={20} className="text-fg-1" />
            </div>
            <div>
              <h2 className="text-base font-semibold">{t('settings.language')}</h2>
              <p className="text-sm text-fg-1">{t('settings.languageDesc')}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Select
            className="w-full sm:max-w-80"
            aria-label={t('settings.language')}
            value={currentLang.code}
            onValueChange={handleLanguageChange}
            options={LANGUAGES.map((lang) => ({ value: lang.code, label: lang.name }))}
          />
        </CardContent>
      </Card>

      {/* 窗口行为设置 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <Monitor size={20} className="text-fg-1" />
            </div>
            <div>
              <h2 className="text-base font-semibold">{t('windowBehavior.title')}</h2>
              <p className="text-sm text-fg-1">{t('windowBehavior.desc')}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {/* 当前设置显示 */}
            <div className="flex items-center justify-between p-4 rounded-md bg-bg-2">
              <div>
                <div className="font-medium">{t('windowBehavior.closeBehavior')}</div>
                <div className="text-sm text-fg-2 mt-0.5">
                  {closeBehavior === 'minimize'
                    ? t('windowBehavior.minimizeToTray')
                    : closeBehavior === 'exit'
                      ? t('windowBehavior.exitApp')
                      : t('windowBehavior.askEveryTime')}
                </div>
              </div>
              {closeBehavior && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleResetCloseBehavior}
                  icon={<RotateCcw size={16} />}
                  className="text-fg-1 hover:text-fg-0 hover:bg-bg-3"
                >
                  {t('windowBehavior.reset')}
                </Button>
              )}
            </div>

            {/* 说明 */}
            <div className="flex items-start gap-2 p-3 rounded-md bg-bg-2 text-sm text-fg-1">
              <Info size={16} className="shrink-0 mt-0.5" />
              <span>{t('windowBehavior.closeBehaviorDesc')}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default SettingsPage;
