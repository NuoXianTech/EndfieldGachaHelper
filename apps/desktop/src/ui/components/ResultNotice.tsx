import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { FileText, FolderOpen, Loader2 } from 'lucide-react';
import { Button } from './Button';
import { StatusNotice } from './StatusNotice';

export type ResultMessage = { type: 'success' | 'error'; text: string; filePath?: string };

/** Actionable results stay available until dismissed; they never displace page content. */
export function ResultNotice({
  message,
  onDismiss,
  onOpenFolder,
}: {
  message: ResultMessage;
  onDismiss: () => void;
  onOpenFolder: (path: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [opening, setOpening] = useState(false);
  const [folderError, setFolderError] = useState(false);
  const fileName = message.filePath?.split(/[\\/]/).at(-1);
  const directory = message.filePath?.slice(
    0,
    Math.max(message.filePath.lastIndexOf('/'), message.filePath.lastIndexOf('\\')) + 1,
  );
  async function openFolder() {
    if (!message.filePath || opening) return;
    setOpening(true);
    setFolderError(false);
    try {
      await onOpenFolder(message.filePath);
    } catch {
      setFolderError(true);
    } finally {
      setOpening(false);
    }
  }
  return createPortal(
    <aside className="fixed right-4 top-20 z-[10002] max-h-[calc(100dvh-96px)] w-[400px] max-w-[calc(100vw-32px)] overflow-y-auto rounded-lg border border-control-border bg-bg-1 shadow-panel sm:right-6">
      <StatusNotice
        title={message.text}
        tone={message.type}
        onDismiss={onDismiss}
        className="border-0 rounded-none"
      >
        {message.filePath ? (
          <div>
            <div className="mb-3 flex items-start gap-2.5">
              <FileText size={18} className="mt-0.5 shrink-0 text-fg-2" aria-hidden="true" />
              <div className="min-w-0 select-text">
                <p className="break-all text-[13px] font-medium text-fg-0" title={message.filePath}>
                  {fileName}
                </p>
                <p className="mt-1 break-all text-xs leading-relaxed text-fg-2">{directory}</p>
              </div>
            </div>
            {folderError ? (
              <p role="alert" className="mb-3 text-xs text-red-700 dark:text-red-400">
                {t('settings.openFolderError')}
              </p>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void openFolder()}
              disabled={opening}
              icon={
                opening ? <Loader2 size={15} className="animate-spin" /> : <FolderOpen size={15} />
              }
            >
              {t('settings.openFolder')}
            </Button>
          </div>
        ) : null}
      </StatusNotice>
    </aside>,
    document.body,
  );
}
