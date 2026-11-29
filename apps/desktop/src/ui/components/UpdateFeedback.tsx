import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import { useUpdate } from '../../hooks/update';
import { Button } from './Button';
import { StatusNotice } from './StatusNotice';

/** The About panel and floating notice share status copy, progress and recovery actions. */
export function UpdateFeedback({
  compact = false,
  onDismiss,
  onDetails,
}: {
  compact?: boolean;
  onDismiss?: () => void;
  onDetails?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const {
    status,
    updateInfo,
    progress,
    error,
    errorStage,
    isPortable,
    checkForUpdate,
    downloadAndInstall,
    restartApp,
    setToastOpen,
  } = useUpdate();
  const [pending, setPending] = useState(false);
  const stage = errorStage ?? 'check';
  const percent = Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.round(progress))) : 0;
  const title =
    status === 'error'
      ? t(`updateFeedback.${stage}ErrorTitle`)
      : status === 'available'
        ? t('updateFeedback.availableTitle', { version: updateInfo?.version ?? '—' })
        : status === 'not-available'
          ? t('settings.upToDate')
          : status === 'downloading'
            ? t(
                percent === 100
                  ? 'updateFeedback.finishingTitle'
                  : 'updateFeedback.downloadingTitle',
              )
            : t(
                `updateFeedback.${status === 'ready' ? 'ready' : status === 'checking' ? 'checking' : 'idle'}Title`,
              );
  const description =
    status === 'error'
      ? t(`updateFeedback.${stage}ErrorDescription`)
      : status === 'available'
        ? isPortable
          ? t('updater.portableDesc', '便携版不支持自动更新，请手动下载最新版本')
          : t('updateFeedback.availableDescription')
        : status === 'not-available'
          ? t('updateFeedback.currentDescription')
          : t(
              `updateFeedback.${status === 'downloading' ? 'downloading' : status === 'ready' ? 'ready' : status === 'checking' ? 'checking' : 'idle'}Description`,
            );
  const tone =
    status === 'error'
      ? 'error'
      : status === 'available'
        ? 'available'
        : status === 'checking' || status === 'downloading'
          ? 'busy'
          : status === 'ready' || status === 'not-available'
            ? 'success'
            : 'neutral';
  const releaseDate = updateInfo?.date ? new Date(updateInfo.date) : null;
  const releaseLabel =
    releaseDate && Number.isFinite(releaseDate.getTime())
      ? releaseDate.toLocaleString(i18n.language)
      : updateInfo?.date;
  async function run(action: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    if (compact) setToastOpen(true);
    try {
      await action();
    } finally {
      setPending(false);
    }
  }
  const recheck = () => checkForUpdate('manual');
  const retry =
    stage === 'restart'
      ? restartApp
      : stage === 'download' && !isPortable && updateInfo
        ? downloadAndInstall
        : recheck;
  const retryLabel =
    retry === restartApp
      ? 'retryRestart'
      : retry === downloadAndInstall
        ? 'retryDownload'
        : 'retryCheck';
  const linkClass =
    'inline-flex items-center gap-1.5 rounded-sm border border-control-border bg-control px-3 py-2 text-xs font-medium text-fg-0 hover:bg-bg-3';
  const hasActions = status !== 'checking' && (status !== 'downloading' || onDetails);
  return (
    <StatusNotice
      title={title}
      description={description}
      tone={tone}
      onDismiss={onDismiss}
      actions={
        hasActions ? (
          <>
            {status === 'error' ? (
              <Button
                size="sm"
                variant="primary"
                loading={pending}
                onClick={() => void run(retry)}
                icon={<RefreshCw size={14} />}
              >
                {t(`updateFeedback.${retryLabel}`)}
              </Button>
            ) : null}
            {status === 'idle' || status === 'not-available' ? (
              <Button
                size="sm"
                variant="secondary"
                loading={pending}
                onClick={() => void run(recheck)}
                icon={<RefreshCw size={14} />}
              >
                {t('settings.checkUpdate')}
              </Button>
            ) : null}
            {status === 'available' ? (
              isPortable ? (
                <>
                  <a
                    href="https://github.com/NuoXianTech/EndfieldGachaHelper/releases"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    <ExternalLink size={14} />
                    {t('updater.portableDownloadGithub', 'GitHub 下载')}
                  </a>
                  <a
                    href="https://nuoxiana.cn"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    <ExternalLink size={14} />
                    {t('updater.portableDownloadChina', '国内下载')}
                  </a>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  loading={pending}
                  onClick={() => void run(downloadAndInstall)}
                  icon={<Download size={14} />}
                >
                  {t('settings.downloadUpdate')}
                </Button>
              )
            ) : null}
            {status === 'available' && !compact ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() => void run(recheck)}
                icon={<RefreshCw size={14} />}
              >
                {t('updateFeedback.retryCheck')}
              </Button>
            ) : null}
            {status === 'ready' ? (
              <Button
                size="sm"
                variant="primary"
                loading={pending}
                onClick={() => void run(restartApp)}
                icon={<RefreshCw size={14} />}
              >
                {t('settings.restartNow')}
              </Button>
            ) : null}
            {onDetails ? (
              <Button size="sm" variant="secondary" disabled={pending} onClick={onDetails}>
                {t('updater.toastViewDetails', '查看详情')}
              </Button>
            ) : null}
          </>
        ) : null
      }
    >
      {status === 'error' && error ? (
        <details key={error} className="group rounded-sm border border-border bg-bg-2">
          <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-fg-1 hover:text-fg-0">
            {t('updateFeedback.errorDetails')}
          </summary>
          <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap border-t border-border p-3 font-mono text-xs leading-relaxed text-fg-1 [overflow-wrap:anywhere]">
            {error}
          </pre>
        </details>
      ) : null}
      {status === 'available' && !compact && (releaseLabel || updateInfo?.body) ? (
        <div className="space-y-2">
          {releaseLabel ? <p className="text-xs text-fg-2">{releaseLabel}</p> : null}
          {updateInfo?.body ? (
            <div className="rounded-sm border border-border bg-bg-2 p-3">
              <h3 className="mb-2 text-xs font-semibold text-fg-0">{t('settings.updateNotes')}</h3>
              <p className="max-h-48 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-fg-1 [overflow-wrap:anywhere]">
                {updateInfo.body}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
      {status === 'downloading' ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-1">
            <span>
              {updateInfo
                ? t('updateFeedback.version', { version: updateInfo.version })
                : t('settings.downloading')}
            </span>
            <span className="font-display text-sm font-semibold tabular-nums text-fg-0">
              {percent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={t('updateFeedback.progress')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1.5 overflow-hidden rounded-xs bg-bg-3"
          >
            <div
              className="h-full bg-fg-0 transition-[width] duration-150"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      ) : null}
    </StatusNotice>
  );
}
