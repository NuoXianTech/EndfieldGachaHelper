import { useEffect, useEffectEvent } from 'react';
import type { RefObject } from 'react';

type Layer = { priority: number };
const layers: Layer[] = [];
const topLayer = () =>
  layers.reduce<Layer | undefined>(
    (top, layer) => (!top || layer.priority >= top.priority ? layer : top),
    undefined,
  );
let savedOverflow = '';
const focusable =
  'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Only the top dialog owns Escape/Tab; nested dialogs share one scroll lock. */
export function useDialogLayer(
  open: boolean,
  container: RefObject<HTMLElement | null>,
  onClose: () => void,
  priority = 10000,
) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (!open) return;
    const layer = { priority };
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!layers.length) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    layers.push(layer);
    const root = container.current;
    const candidates = () =>
      [...(root?.querySelectorAll<HTMLElement>(focusable) ?? [])].filter(
        (element) =>
          !element.closest('[hidden], [inert]') &&
          getComputedStyle(element).visibility !== 'hidden' &&
          getComputedStyle(element).display !== 'none',
      );
    if (topLayer() === layer)
      (
        root?.querySelector<HTMLElement>('[data-dialog-autofocus]') ??
        candidates()[0] ??
        root
      )?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (topLayer() !== layer || event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      } else if (event.key === 'Tab') {
        const elements = candidates();
        const first = elements[0];
        const last = elements.at(-1);
        if (!first || !last) {
          event.preventDefault();
          root?.focus();
          return;
        }
        if (
          !root?.contains(document.activeElement) ||
          (event.shiftKey ? document.activeElement === first : document.activeElement === last)
        ) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const wasTop = topLayer() === layer;
      const index = layers.indexOf(layer);
      if (index >= 0) layers.splice(index, 1);
      if (!layers.length) document.body.style.overflow = savedOverflow;
      if (wasTop && previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open, container, priority]);
}
