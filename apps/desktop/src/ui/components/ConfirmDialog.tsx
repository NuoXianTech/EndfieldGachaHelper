import { useDialogLayer } from '../lib/useDialogLayer';
import { useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  icon?: React.ReactNode;
  loading?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmText = '确认',
  cancelText = '取消',
  danger = false,
  icon,
  loading = false,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const portalRoot = useMemo(() => document.body, []);

  const dialogRef = useRef<HTMLDivElement>(null);
  const handleCancel = () => { if (!loading) onCancel(); };
  useDialogLayer(open, dialogRef, handleCancel);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[10000]">
      {/* Backdrop */}
      <button
        type="button"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={handleCancel}
        disabled={loading}
        aria-label="关闭"
      />

      {/* Dialog */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          className="pointer-events-auto w-full max-w-md rounded-lg border border-border bg-bg-1 shadow-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-border bg-bg-3/40">
            <div className="flex items-start gap-3">
              {icon ? (
                <div
                  className={`
                    mt-0.5 w-10 h-10 rounded-md flex items-center justify-center shrink-0
                    ${danger ? 'bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30' : 'bg-brand/15 text-brand-ink border border-brand/30'}
                  `}
                >
                  {icon}
                </div>
              ) : null}
              <div className="min-w-0">
                <div
                  className={`text-lg font-semibold ${danger ? 'text-red-700 dark:text-red-400' : 'text-fg-0'}`}
                >
                  {title}
                </div>
                {description ? (
                  <div className="mt-1 text-sm text-fg-1 leading-relaxed">{description}</div>
                ) : null}
              </div>
            </div>
          </div>

          <div className="px-5 py-4 bg-bg-2/20">
            {error ? <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400 [overflow-wrap:anywhere]">{error}</p> : null}
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={handleCancel} disabled={loading} data-dialog-autofocus>
                {cancelText}
              </Button>
              <Button
                variant={danger ? 'ghost' : 'accent'}
                onClick={onConfirm}
                loading={loading}
                className={
                  danger
                    ? 'text-red-700 dark:text-red-400 hover:bg-red-500/10 border border-red-500/30'
                    : ''
                }
              >
                {confirmText}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    portalRoot,
  );
}

export default ConfirmDialog;
