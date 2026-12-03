/**
 * 自定义窗口标题栏组件
 * 替代系统默认标题栏，提供拖拽、最小化、最大化、关闭功能
 * 设计风格：工业科幻，与应用整体视觉一致
 */

import { useState, useEffect, useCallback } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useTranslation } from 'react-i18next';
import { Minus, Square, X, Copy } from 'lucide-react';

export type TitleBarProps = {
  /** 点击关闭按钮的回调，用于触发关闭确认逻辑 */
  onCloseClick?: () => void;
};

export function TitleBar({ onCloseClick }: TitleBarProps = {}) {
  const { t } = useTranslation();
  const [isMaximized, setIsMaximized] = useState(false);

  // 监听窗口最大化状态变化
  useEffect(() => {
    if (!isTauri()) return;
    const checkMaximized = async () => {
      try {
        const maximized = await getCurrentWindow().isMaximized();
        setIsMaximized(maximized);
      } catch (e) {
        console.error('[TitleBar] Failed to check maximized state:', e);
      }
    };

    void checkMaximized();

    // 监听窗口 resize 事件来更新状态
    const unlisten = getCurrentWindow().onResized(() => {
      void (async () => {
        try {
          const maximized = await getCurrentWindow().isMaximized();
          setIsMaximized(maximized);
        } catch (e) {
          console.error('[TitleBar] Failed to check maximized state on resize:', e);
        }
      })();
    });

    return () => {
      void unlisten.then((fn) => fn());
    };
  }, []);

  // 拖拽窗口 - Tauri v2 需要手动调用 startDragging
  const handleDragStart = useCallback(async (e: React.MouseEvent) => {
    // 只响应鼠标左键
    if (e.button !== 0) return;
    try {
      await getCurrentWindow().startDragging();
    } catch (err) {
      console.error('[TitleBar] Failed to start dragging:', err);
    }
  }, []);

  // 双击最大化/还原
  const handleDoubleClick = useCallback(async () => {
    try {
      await getCurrentWindow().toggleMaximize();
    } catch (err) {
      console.error('[TitleBar] Failed to toggle maximize:', err);
    }
  }, []);

  const handleMinimize = useCallback(async () => {
    try {
      await getCurrentWindow().minimize();
    } catch (err) {
      console.error('[TitleBar] Failed to minimize:', err);
    }
  }, []);

  const handleToggleMaximize = useCallback(async () => {
    try {
      await getCurrentWindow().toggleMaximize();
    } catch (err) {
      console.error('[TitleBar] Failed to toggle maximize:', err);
    }
  }, []);

  // 处理关闭按钮点击
  // 如果提供了 onCloseClick 回调，则调用它（用于显示确认弹窗）
  // 否则触发原生窗口关闭事件（会被 Rust 端拦截并发送事件到前端）
  const handleClose = useCallback(async () => {
    if (onCloseClick) {
      onCloseClick();
    } else {
      try {
        await getCurrentWindow().close();
      } catch (err) {
        console.error('[TitleBar] Failed to close:', err);
      }
    }
  }, [onCloseClick]);

  if (!isTauri()) return null;

  return (
    <header className="relative z-[9999] flex h-8 shrink-0 select-none items-stretch border-b border-[#444] bg-[#222]">
      {/* 拖拽区域 - 整个标题栏 */}
      <div
        className="flex flex-1 cursor-default items-center pl-3.5"
        onMouseDown={(e) => void handleDragStart(e)}
        onDoubleClick={() => void handleDoubleClick()}
      >
        {/* Logo 和标题 */}
        <div className="pointer-events-none flex items-center gap-2.5">
          <img
            src="/icon.png"
            alt=""
            draggable={false}
            className="size-4.5 shrink-0 object-contain"
          />
          <span className="text-[11px] font-semibold tracking-wide text-white/90">
            {t('app.title')}
          </span>
        </div>
      </div>

      {/* 窗口控制按钮 */}
      <div className="flex h-full items-stretch">
        {/* 最小化 */}
        <button
          type="button"
          className="flex w-11.5 items-center justify-center text-white/70 transition-colors hover:bg-white/10 hover:text-white active:bg-white/15"
          onClick={() => void handleMinimize()}
          aria-label={t('titlebar.minimize')}
        >
          <Minus size={14} strokeWidth={2} />
        </button>

        {/* 最大化/还原 */}
        <button
          type="button"
          className="flex w-11.5 items-center justify-center text-white/70 transition-colors hover:bg-white/10 hover:text-white active:bg-white/15"
          onClick={() => void handleToggleMaximize()}
          aria-label={isMaximized ? t('titlebar.restore') : t('titlebar.maximize')}
        >
          {isMaximized ? (
            <Copy size={12} strokeWidth={2} className="rotate-180" />
          ) : (
            <Square size={11} strokeWidth={2} />
          )}
        </button>

        {/* 关闭 */}
        <button
          type="button"
          className="flex w-11.5 items-center justify-center text-white/70 transition-colors hover:bg-[#e81123] hover:text-white active:bg-[#bf0f1d]"
          onClick={() => void handleClose()}
          aria-label={t('titlebar.close')}
        >
          <X size={15} strokeWidth={2} />
        </button>
      </div>
    </header>
  );
}

export default TitleBar;
