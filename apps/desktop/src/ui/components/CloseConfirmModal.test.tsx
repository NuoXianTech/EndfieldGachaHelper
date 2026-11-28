import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CloseConfirmModal } from './CloseConfirmModal';
import '../../i18n';
afterEach(cleanup);

it('resets the remember choice on reopening and releases the body scroll lock', () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  const view = render(<CloseConfirmModal open onConfirm={onConfirm} onClose={onClose} />);
  const checkbox = screen.getByRole<HTMLInputElement>('checkbox');
  fireEvent.click(checkbox);
  expect(checkbox.checked).toBe(true);
  expect(document.body.style.overflow).toBe('hidden');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(1);
  view.rerender(<CloseConfirmModal open={false} onConfirm={onConfirm} onClose={onClose} />);
  expect(document.body.style.overflow).not.toBe('hidden');
  view.rerender(<CloseConfirmModal open onConfirm={onConfirm} onClose={onClose} />);
  expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: /最小化到托盘/ }));
  expect(onConfirm).toHaveBeenCalledWith('minimize', false);
});
