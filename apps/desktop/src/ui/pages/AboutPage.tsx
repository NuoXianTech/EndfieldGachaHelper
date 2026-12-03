/**
 * 关于页面
 * 显示应用版本、开源声明、许可证等信息
 */

import { useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Info,
  ExternalLink,
  Code2,
  RefreshCw,
  Scale,
  Heart,
  Clock,
  Layers,
  Wrench,
  FileText,
  Shield,
} from 'lucide-react';
import { useUpdate } from '../../hooks/update';
import { UpdateFeedback } from '../components/UpdateFeedback';
import { useAppInfo } from '../../hooks/useAppInfo';
import { Card, CardHeader, CardContent, Badge, LegalModal } from '../components';

/** 开源软件许可证徽章组件 */
function OSSBadge({ name, license, url }: { name: string; license: string; url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group inline-flex max-w-full items-center gap-2 rounded-sm border border-control-border bg-control px-3 py-2 text-fg-0 transition-colors hover:border-fg-2 hover:bg-bg-3 focus-visible:border-fg-2"
      title={`${name} - ${license}`}
    >
      <span className="min-w-0 text-xs font-medium">{name}</span>
      <span className="shrink-0 border-l border-border pl-2 text-[10px] text-fg-2">{license}</span>
      <ExternalLink
        size={12}
        aria-hidden="true"
        className="shrink-0 text-fg-2 transition-colors group-hover:text-fg-0 group-focus-visible:text-fg-0"
      />
    </a>
  );
}

export function AboutPage() {
  const { t } = useTranslation();
  const { version } = useAppInfo();

  // 用户协议弹窗
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<'terms' | 'privacy'>('terms');

  const { lastCheckedAt, nextAutoCheckAt } = useUpdate();

  const lastCheckedLabel = useMemo(() => {
    if (!lastCheckedAt) return t('updater.neverChecked', '未检查');
    try {
      return new Date(lastCheckedAt).toLocaleString();
    } catch {
      return String(lastCheckedAt);
    }
  }, [lastCheckedAt, t]);

  const nextCheckLabel = useMemo(() => {
    if (!nextAutoCheckAt) return t('updater.unknownNextCheck', '—');
    try {
      return new Date(nextAutoCheckAt).toLocaleString();
    } catch {
      return String(nextAutoCheckAt);
    }
  }, [nextAutoCheckAt, t]);

  // 打开协议弹窗
  const openLegalModal = useCallback((tab: 'terms' | 'privacy') => {
    setLegalModalTab(tab);
    setLegalModalOpen(true);
  }, []);

  return (
    <div className="space-y-4">
      {/* 应用信息头部 */}
      <Card className="overflow-hidden">
        <div className="relative">
          <div className="relative border-l-4 border-fg-0 bg-[url('/ui/contours.svg')] bg-right bg-no-repeat px-5 py-6">
            <div className="flex flex-wrap items-center gap-6">
              {/* 应用图标 */}
              <img
                src="/icon.png"
                alt={t('common.appIconAlt')}
                className="size-16 shrink-0 object-contain"
              />

              <div className="flex-1">
                <h2 className="text-2xl font-bold text-fg-0 mb-1">{t('app.title')}</h2>
                <p className="text-fg-2 text-sm mb-3">{t('settings.aboutDesc')}</p>
                <div className="flex items-center gap-3">
                  <Badge variant="version">v{version}</Badge>
                  <span className="text-xs text-fg-2">
                    {t('settings.techValue', 'Tauri + React + TypeScript')}
                  </span>
                </div>
              </div>

              {/* 原作者与维护作者 */}
              <div className="flex flex-col items-start gap-2">
                <div className="flex items-center gap-2 border-l-2 border-border pl-3 py-1">
                  <Heart size={14} className="text-brand-ink" />
                  <span className="text-xs text-fg-2">
                    {t('settings.originalAuthor', '原作者')}
                  </span>
                  <span className="text-sm font-medium text-fg-0">@Yuki</span>
                </div>
                <div className="flex items-center gap-2 border-l-2 border-border pl-3 py-1">
                  <Code2 size={14} className="text-brand-ink" />
                  <span className="text-xs text-fg-2">{t('settings.maintainer', '维护作者')}</span>
                  <span className="text-sm font-medium text-fg-0">@nuoxi4n</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* 版本更新 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <RefreshCw size={20} className="text-brand-ink" />
            </div>
            <div>
              <h2 className="text-base font-semibold">{t('about.versionUpdate', '版本更新')}</h2>
              <p className="text-sm text-fg-1">
                {t('about.versionUpdateDesc', '检查 GitHub 最新版本，前往发布页下载')}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-fg-1">
            <span>{t('settings.version', '版本')}</span>
            <Badge variant="version">v{version}</Badge>
            <span className="text-fg-2">{t('updater.autoCheckEnabled', '自动检查：已启用')}</span>
          </div>
          <UpdateFeedback />
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-fg-2">
            <span className="inline-flex items-center gap-1.5">
              <Clock size={12} />
              {t('updater.lastChecked', '上次检查')}: {lastCheckedLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock size={12} />
              {t('updater.nextCheck', '下次检查')}: {nextCheckLabel}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* 开源软件声明 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <Code2 size={20} className="text-fg-1" />
            </div>
            <div>
              <h2 className="text-base font-semibold">
                {t('settings.openSource', '开源软件声明')}
              </h2>
              <p className="text-sm text-fg-1">
                {t('settings.openSourceDesc', '本软件基于以下开源项目构建，特此致谢：')}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {/* 核心框架 */}
            <div className="p-3 rounded-md bg-bg-2 border border-border">
              <div className="text-xs font-medium text-fg-1 mb-2 flex items-center gap-2">
                <Code2 size={14} aria-hidden="true" className="text-fg-1" />
                {t('settings.ossCoreFramework', '核心框架')}
              </div>
              <div className="flex flex-wrap gap-2">
                <OSSBadge name="Tauri" license="MIT/Apache-2.0" url="https://tauri.app" />
                <OSSBadge name="React" license="MIT" url="https://react.dev" />
                <OSSBadge name="TypeScript" license="Apache-2.0" url="https://typescriptlang.org" />
              </div>
            </div>

            {/* UI 相关 */}
            <div className="p-3 rounded-md bg-bg-2 border border-border">
              <div className="text-xs font-medium text-fg-1 mb-2 flex items-center gap-2">
                <Layers size={14} aria-hidden="true" className="text-fg-1" />
                {t('settings.ossUILibs', 'UI 组件')}
              </div>
              <div className="flex flex-wrap gap-2">
                <OSSBadge name="Tailwind CSS" license="MIT" url="https://tailwindcss.com" />
                <OSSBadge name="Lucide Icons" license="ISC" url="https://lucide.dev" />
                <OSSBadge name="React Router" license="MIT" url="https://reactrouter.com" />
              </div>
            </div>

            {/* 工具库 */}
            <div className="p-3 rounded-md bg-bg-2 border border-border">
              <div className="text-xs font-medium text-fg-1 mb-2 flex items-center gap-2">
                <Wrench size={14} aria-hidden="true" className="text-fg-1" />
                {t('settings.ossUtils', '工具库')}
              </div>
              <div className="flex flex-wrap gap-2">
                <OSSBadge name="i18next" license="MIT" url="https://i18next.com" />
                <OSSBadge name="Vite" license="MIT" url="https://vitejs.dev" />
                <OSSBadge name="Serde" license="MIT/Apache-2.0" url="https://serde.rs" />
              </div>
            </div>

            <p className="text-xs text-fg-2 leading-relaxed px-1">
              {t(
                'settings.ossNotice',
                '以上开源项目均遵循各自的开源许可证。完整依赖列表及许可证详情请查阅项目源代码。',
              )}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* 开源许可证 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <Scale size={20} className="text-fg-1" />
            </div>
            <div>
              <h2 className="text-base font-semibold">{t('settings.license', '开源许可')}</h2>
              <p className="text-sm text-fg-1">
                {t('settings.licenseDesc', '本项目基于 Apache License 2.0 协议开源')}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-md bg-bg-2 border border-border">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Code2 size={18} className="text-fg-1" />
                <span className="text-sm text-fg-1">{t('settings.licenseLabel')}:</span>
                <span className="text-sm px-2 py-0.5 rounded-sm border border-control-border bg-control text-fg-0 font-medium">
                  {t('settings.licenseType', 'Apache-2.0')}
                </span>
              </div>
            </div>
            <a
              href="https://www.apache.org/licenses/LICENSE-2.0"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-sm text-xs font-medium text-fg-0 bg-control hover:bg-bg-3 border border-control-border hover:border-fg-2 transition-colors"
            >
              {t('settings.viewLicense', '查看许可证')}
              <ExternalLink size={14} />
            </a>
          </div>
        </CardContent>
      </Card>

      {/* 法律声明与协议 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <Info size={20} className="text-fg-2" />
            </div>
            <div>
              <h2 className="text-base font-semibold">{t('about.legal', '法律声明')}</h2>
              <p className="text-sm text-fg-1">{t('about.legalDesc', '免责声明与用户协议')}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {/* 免责声明 */}
            <div className="p-4 rounded-lg bg-bg-2/50 border border-border/50 text-sm text-fg-2 leading-relaxed">
              {t('settings.disclaimer')}
            </div>

            {/* 用户协议与隐私政策链接 */}
            <div className="flex flex-wrap items-center justify-center gap-4 py-2">
              <button
                type="button"
                onClick={() => openLegalModal('terms')}
                className="flex items-center gap-1.5 rounded-sm text-fg-1 hover:text-fg-0 hover:underline underline-offset-4 transition-colors text-sm font-medium"
              >
                <FileText size={14} aria-hidden="true" />
                {t('legal.termsLink', '《用户协议》')}
              </button>
              <span className="text-fg-2">|</span>
              <button
                type="button"
                onClick={() => openLegalModal('privacy')}
                className="flex items-center gap-1.5 rounded-sm text-fg-1 hover:text-fg-0 hover:underline underline-offset-4 transition-colors text-sm font-medium"
              >
                <Shield size={14} aria-hidden="true" />
                {t('legal.privacyLink', '《隐私政策》')}
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 打赏作者 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="size-9 shrink-0 rounded-sm border border-border bg-bg-1/60 flex items-center justify-center">
              <span className="text-xl">☕</span>
            </div>
            <div>
              <h2 className="text-base font-semibold">{t('settings.supportAuthor', '打赏作者')}</h2>
              <p className="text-sm text-fg-1">
                {t('settings.supportAuthorDesc', '如果这个工具对你有帮助，可以请作者喝杯咖啡~')}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center gap-4 py-4">
            <div className="relative group">
              <div className="relative p-3 bg-white rounded-md border border-border">
                <img
                  src="/wechat.png"
                  alt={t('settings.supportAuthor', '打赏作者')}
                  className="w-40 h-40 object-contain"
                />
              </div>
            </div>
            <span className="text-xs text-fg-2/60">
              {t('settings.scanToSupport', '微信扫码打赏')}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* 用户协议与隐私政策弹窗 */}
      <LegalModal
        open={legalModalOpen}
        onOpenChange={setLegalModalOpen}
        initialTab={legalModalTab}
      />
    </div>
  );
}

export default AboutPage;
