import type { ReactNode } from 'react';
import { Children } from 'react';
import { AlertCircle, AlertTriangle, Check, Download, Info, Loader2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { twMerge } from 'tailwind-merge';

type NoticeTone = 'neutral' | 'success' | 'warning' | 'error' | 'busy' | 'available';

/** Shared visual structure for inline status and floating operation results. */
export function StatusNotice({
  title,
  description,
  tone = 'neutral',
  children,
  actions,
  onDismiss,
  className,
}: {
  title: string;
  description?: string;
  tone?: NoticeTone;
  children?: ReactNode;
  actions?: ReactNode;
  onDismiss?: (() => void) | undefined;
  className?: string;
}) {
  const { t } = useTranslation();
  const Icon =
    tone === 'error'
      ? AlertCircle
      : tone === 'warning'
        ? AlertTriangle
        : tone === 'success'
          ? Check
          : tone === 'busy'
            ? Loader2
            : tone === 'available'
              ? Download
              : Info;
  return (
    <section
      className={twMerge(
        'min-w-0 overflow-hidden rounded-lg border border-control-border bg-bg-1',
        className,
      )}
    >
      <div className="flex items-start gap-3 border-b border-border bg-panel-heading px-4 py-3">
        <span
          aria-hidden="true"
          className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-sm ${tone === 'error' ? 'bg-red-700 text-white' : tone === 'available' || tone === 'warning' ? 'bg-brand text-black' : 'bg-fg-0 text-bg-1'}`}
        >
          <Icon size={16} className={tone === 'busy' ? 'animate-spin' : ''} />
        </span>
        <div role={tone === 'error' ? 'alert' : 'status'} className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold leading-6 text-fg-0">{title}</p>
          {description ? (
            <p className="mt-0.5 text-xs leading-relaxed text-fg-1 [overflow-wrap:anywhere]">
              {description}
            </p>
          ) : null}
        </div>
        {onDismiss ? (
          <button
            type="button"
            aria-label={t('common.dismiss')}
            onClick={onDismiss}
            className="-mr-1 grid size-7 shrink-0 place-items-center rounded-sm text-fg-1 hover:bg-bg-3"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>
      {Children.toArray(children).length || actions ? (
        <div className="space-y-3 p-4">
          {children}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
    </section>
  );
}
