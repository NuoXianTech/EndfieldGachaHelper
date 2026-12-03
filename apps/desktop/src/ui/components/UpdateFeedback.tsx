import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useUpdate } from '../../hooks/update';
import { GITHUB_RELEASES_URL } from '../../lib/githubReleases';
import { Button } from './Button';
import { StatusNotice } from './StatusNotice';

/** Shared release information and manual download link for the panel and toast. */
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
  const { status, updateInfo, error, checkForUpdate, setToastOpen } = useUpdate();
  const [pending, setPending] = useState(false);
  const title =
    status === 'error'
      ? t('updateFeedback.checkErrorTitle')
      : status === 'available'
        ? t('updateFeedback.availableTitle', { version: updateInfo?.version ?? '—' })
        : status === 'not-available'
          ? t('settings.upToDate')
          : t(`updateFeedback.${status === 'checking' ? 'checking' : 'idle'}Title`);
  const description =
    status === 'error'
      ? t('updateFeedback.checkErrorDescription')
      : status === 'not-available'
        ? t('updateFeedback.currentDescription')
        : t(
            `updateFeedback.${status === 'available' ? 'available' : status === 'checking' ? 'checking' : 'idle'}Description`,
          );
  const tone =
    status === 'error'
      ? 'error'
      : status === 'available'
        ? 'available'
        : status === 'checking'
          ? 'busy'
          : status === 'not-available'
            ? 'success'
            : 'neutral';
  const releaseDate = updateInfo?.date ? new Date(updateInfo.date) : null;
  const releaseLabel =
    releaseDate && Number.isFinite(releaseDate.getTime())
      ? releaseDate.toLocaleString(i18n.language)
      : updateInfo?.date;

  async function recheck() {
    if (pending) return;
    setPending(true);
    if (compact) setToastOpen(true);
    try {
      await checkForUpdate('manual');
    } finally {
      setPending(false);
    }
  }

  return (
    <StatusNotice
      title={title}
      description={description}
      tone={tone}
      onDismiss={onDismiss}
      actions={
        status !== 'checking' ? (
          <>
            <a
              href={updateInfo?.url ?? GITHUB_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-sm border border-control-border bg-control px-3 py-2 text-xs font-medium text-fg-0 hover:bg-bg-3"
            >
              <ExternalLink size={14} />
              {t(
                status === 'available'
                  ? 'updateFeedback.downloadGithub'
                  : 'updateFeedback.openReleases',
              )}
            </a>
            {status !== 'available' || !compact ? (
              <Button
                size="sm"
                variant={status === 'error' ? 'primary' : 'secondary'}
                loading={pending}
                onClick={() => void recheck()}
                icon={<RefreshCw size={14} />}
              >
                {t(
                  status === 'error' || status === 'available'
                    ? 'updateFeedback.retryCheck'
                    : 'settings.checkUpdate',
                )}
              </Button>
            ) : null}
            {onDetails ? (
              <Button size="sm" variant="secondary" disabled={pending} onClick={onDetails}>
                {t('updater.toastViewDetails')}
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
    </StatusNotice>
  );
}
