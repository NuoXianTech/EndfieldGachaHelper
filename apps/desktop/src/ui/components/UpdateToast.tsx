import { useNavigate } from 'react-router-dom';
import { Download, RefreshCw, Sparkles, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { useUpdate } from '../../hooks/update';

export function UpdateToast() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    status,
    updateInfo,
    progress,
    toastOpen,
    setToastOpen,
    downloadAndInstall,
    restartApp,
    isPortable,
  } = useUpdate();

  const visible =
    toastOpen && (status === 'available' || status === 'downloading' || status === 'ready');
  const title = (() => {
    if (status === 'ready') return t('updater.toastReadyTitle', '更新已准备就绪');
    if (status === 'downloading') return t('updater.toastDownloadingTitle', '正在下载更新…');
    return t('updater.toastAvailableTitle', '发现新版本');
  })();

  const subtitle = (() => {
    if (status === 'ready') return t('updater.toastReadyDesc', '点击重启完成更新');
    if (status === 'downloading')
      return t('updater.toastDownloadingDesc', '请稍候，下载完成后将自动重启并安装');
    const v = updateInfo?.version ? `v${updateInfo.version}` : '';
    return t('updater.toastAvailableDesc', '版本 {{version}} 已发布', { version: v });
  })();

  if (!visible) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[10002] w-[360px] max-w-[calc(100vw-40px)]">
      <div
        role="status"
        className="relative overflow-hidden rounded-lg border border-border border-t-3 border-t-brand bg-bg-1 shadow-panel"
      >
        <div className="relative p-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-sm border border-border bg-panel-heading text-fg-0">
              {status === 'ready' ? (
                <RefreshCw size={20} />
              ) : status === 'downloading' ? (
                <Download size={20} />
              ) : (
                <Sparkles size={20} />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {/* 标题 */}
                  <div className="text-fg-0 text-sm font-semibold">{title}</div>
                  {/* 副标题 */}
                  <div className="text-fg-1 mt-0.5 text-xs">{subtitle}</div>
                </div>
                <button
                  type="button"
                  className="p-1.5 rounded-sm text-fg-2 transition-colors hover:bg-bg-3 hover:text-fg-0"
                  aria-label={t('common.dismiss', '关闭')}
                  onClick={() => setToastOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>

              {/* 下载进度条 */}
              {status === 'downloading' ? (
                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-fg-1">{t('settings.downloading', '下载中...')}</span>
                    <span className="font-semibold text-fg-0">{progress}%</span>
                  </div>
                  <div className="h-1.5 rounded-xs bg-bg-3 overflow-hidden">
                    <div
                      className="h-full bg-fg-0 transition-[width] duration-300"
                      style={{
                        width: `${progress}%`,
                      }}
                    />
                  </div>
                </div>
              ) : null}

              {/* 操作按钮 */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {status === 'available' ? (
                  isPortable ? (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setToastOpen(false);
                          void navigate('/about');
                        }}
                      >
                        {t('updater.toastViewDetails', '查看详情')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setToastOpen(false)}>
                        {t('updater.toastLater', '稍后')}
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          void downloadAndInstall().then(() => {
                            setToastOpen(true);
                          });
                        }}
                        icon={<Download size={14} />}
                      >
                        {t('settings.downloadUpdate', '下载更新')}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setToastOpen(false);
                          void navigate('/about');
                        }}
                      >
                        {t('updater.toastViewDetails', '查看详情')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setToastOpen(false)}>
                        {t('updater.toastLater', '稍后')}
                      </Button>
                    </>
                  )
                ) : null}

                {status === 'ready' ? (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        void restartApp();
                      }}
                      icon={<RefreshCw size={14} />}
                    >
                      {t('settings.restartNow', '立即重启')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setToastOpen(false);
                        void navigate('/about');
                      }}
                    >
                      {t('updater.toastViewDetails', '查看详情')}
                    </Button>
                  </>
                ) : null}

                {status === 'downloading' ? (
                  <Button variant="secondary" size="sm" onClick={() => void navigate('/about')}>
                    {t('updater.toastViewDetails', '查看详情')}
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default UpdateToast;
