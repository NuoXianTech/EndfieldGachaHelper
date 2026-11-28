import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { Download, Upload } from 'lucide-react';
import { Button } from '../../components/Button';
import type { StoredAccount } from '../../../lib/storage/types';

type Message = { type: 'success' | 'error'; text: string; filePath?: string };
type Props = { account: StoredAccount | undefined; onMessage: (message: Message) => void };

export function RecordTransferPanel({ account, onMessage }: Props) {
  const { t } = useTranslation();
  const [action, setAction] = useState<string | null>(null);
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<StoredAccount | undefined>(undefined);
  const format = useRef<'json' | 'xlsx'>('json');

  const showError = (error: unknown) => {
    const codes = ['invalidFormat', 'invalidRecord', 'targetRequired', 'accountMismatch', 'missingItem', 'conflict', 'writeFailed'];
    const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : '';
    const detail = error && typeof error === 'object' && 'detail' in error && typeof error.detail === 'string' ? error.detail : '';
    onMessage({ type: 'error', text: codes.includes(code) ? `${t(`settings.transferErrors.${code}`)}${detail ? ` (${detail})` : ''}` : t('settings.compatFailed') });
  };

  const exportFile = async (kind: 'json' | 'xlsx') => {
    if (busy.current || !account) return;
    busy.current = true;
    setAction(`export-${kind}`);
    try {
      const { exportEndfield } = await import('../../../lib/recordTransfer');
      const result = await exportEndfield(account, kind);
      const filePath = await save({ defaultPath: result.filename, filters: [{ name: kind.toUpperCase(), extensions: [kind] }] });
      if (!filePath) return;
      if (typeof result.contents === 'string') await writeTextFile(filePath, result.contents);
      else await writeFile(filePath, result.contents);
      onMessage({ type: 'success', text: t('settings.exportSuccess'), filePath });
    } catch (error) { showError(error); }
    finally { busy.current = false; setAction(null); }
  };

  const pickFile = (kind: 'json' | 'xlsx') => {
    if (busy.current || !input.current) return;
    target.current = account;
    format.current = kind;
    input.current.accept = `.${kind}`;
    input.current.value = '';
    input.current.click();
  };

  const importFile = async (file: File) => {
    if (busy.current) return;
    const selectedAccount = target.current;
    const kind = format.current;
    busy.current = true;
    setAction(`import-${kind}`);
    try {
      const transfer = await import('../../../lib/recordTransfer');
      if (kind === 'xlsx' && !selectedAccount) { onMessage({ type: 'error', text: t('settings.transferErrors.targetRequired') }); return; }
      const result = kind === 'json'
        ? await transfer.importEndfieldJSON(JSON.parse((await file.text()).replace(/^\uFEFF/, '')) as unknown, selectedAccount)
        : await transfer.importEndfieldXLSX(await file.arrayBuffer(), selectedAccount!);
      onMessage({ type: 'success', text: t('settings.compatImportSuccess', {
        characters: result.charRecords, weapons: result.weaponRecords, duplicates: result.duplicates, rewards: result.skippedRewards,
      }) });
    } catch (error) { showError(error); }
    finally { busy.current = false; setAction(null); }
  };

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div className="text-sm font-medium text-fg-0">{t('settings.compatTitle')}</div>
      <p className="text-sm text-fg-1">{t('settings.compatInfo')}</p>
      <p className="text-sm text-fg-1">{t('settings.compatAccount', { name: account ? `${account.roles[0]?.nickName ?? ''} (${account.uid})` : t('settings.compatNoAccount') })}</p>
      <input ref={input} type="file" className="hidden" aria-label={t('settings.compatImportFile')} onChange={event => {
        const file = event.target.files?.[0];
        if (file) void importFile(file);
      }} />
      <div className="grid grid-cols-2 gap-3">
        {(['json', 'xlsx'] as const).map(kind => (
          <div key={kind} className="flex flex-col gap-2">
            <Button variant="primary" disabled={!!action || !account} loading={action === `export-${kind}`} icon={<Download size={18} />} onClick={() => { void exportFile(kind); }}>
              {t(kind === 'json' ? 'settings.compatExportJSON' : 'settings.compatExportXLSX')}
            </Button>
            <Button variant="secondary" disabled={!!action || (kind === 'xlsx' && !account)} loading={action === `import-${kind}`} icon={<Upload size={18} />} onClick={() => pickFile(kind)}>
              {t(kind === 'json' ? 'settings.compatImportJSON' : 'settings.compatImportXLSX')}
            </Button>
          </div>
        ))}
      </div>
      <p className="text-xs text-fg-2">{t('settings.compatExcelInfo')}</p>
    </div>
  );
}
