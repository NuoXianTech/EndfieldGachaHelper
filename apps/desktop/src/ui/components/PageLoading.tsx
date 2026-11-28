import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function PageLoading() {
  const { t } = useTranslation();

  return (
    <div role="status" className="flex h-full items-center justify-center gap-2 p-6 text-sm text-fg-1">
      <Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
      <span>{t('common.loading')}</span>
    </div>
  );
}
