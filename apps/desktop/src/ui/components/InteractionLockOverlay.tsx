import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useInteractionLock } from '../../hooks/useInteractionLock';
import { Button } from './Button';
import { StatusNotice } from './StatusNotice';

export function InteractionLockOverlay() {
  const { t } = useTranslation();
  const lock = useInteractionLock();
  const { locked, onCancel, cancelling } = lock;

  const title = useMemo(() => {
    if (!lock.locked) return '';
    if (lock.titleKey) return t(lock.titleKey, lock.title ?? '');
    return lock.title ?? '';
  }, [lock.locked, lock.title, lock.titleKey, t]);

  const cancelLabel = useMemo(() => {
    if (!lock.locked) return '';
    if (lock.cancelling) return t('sync.cancelling', '正在取消...');
    if (lock.cancelLabelKey) return t(lock.cancelLabelKey, lock.cancelLabel ?? '');
    return lock.cancelLabel ?? t('common.cancel', '取消');
  }, [lock.cancelLabel, lock.cancelLabelKey, lock.cancelling, lock.locked, t]);

  // ESC 触发取消（若可取消）
  useEffect(() => {
    if (!locked || !onCancel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (!cancelling) onCancel?.();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [cancelling, locked, onCancel]);

  if (!lock.locked) return null;

  return (
    <div
      // 需要高于自定义标题栏（titlebar 的 z-index=9999），否则标题栏仍可被点击
      className="fixed inset-0 z-[10000]"
      aria-label={title || t('sync.lockTitle', '正在同步')}
    >
      {/* 透明拦截层：锁定交互但不遮挡页面进度 */}
      <div className="absolute inset-0 z-0 bg-transparent cursor-not-allowed" aria-hidden="true" />

      {/* 右上角锁定提示（小弹窗） */}
      <div className="absolute right-4 top-[calc(38px+1rem)] z-10 w-[360px] max-w-[calc(100vw-2rem)]">
        <StatusNotice
          tone="busy"
          title={lock.cancelling ? cancelLabel : title || t('sync.lockTitle', '正在同步抽卡记录')}
          description={t('sync.lockDesc', '同步期间将暂时锁定操作，避免误触与数据冲突。')}
          className="shadow-panel"
          actions={
            lock.onCancel ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!!lock.cancelling}
                  onClick={() => lock.onCancel?.()}
                  icon={<X size={16} />}
                >
                  {cancelLabel}
                </Button>
                <span className="text-xs text-fg-2">
                  {t('sync.cancelHint', '提示：可按 ESC 取消')}
                </span>
              </>
            ) : undefined
          }
        />
      </div>
    </div>
  );
}

export default InteractionLockOverlay;
