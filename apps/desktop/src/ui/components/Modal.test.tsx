import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

afterEach(cleanup);

it('dismisses only the top nested dialog and keeps the parent scroll lock and focus', () => {
  function Nested() {
    const [parent, setParent] = useState(true);
    const [child, setChild] = useState(false);
    return (
      <Modal open={parent} onOpenChange={setParent} title="Parent">
        <button onClick={() => setChild(true)}>Open child</button>
        <Modal open={child} onOpenChange={setChild} title="Child" backdrop="light">
          <button>Child action</button>
        </Modal>
      </Modal>
    );
  }
  render(<Nested />);
  fireEvent.click(screen.getByRole('button', { name: 'Open child' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Child' })).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Parent' })).toBeTruthy();
  expect(document.body.style.overflow).toBe('hidden');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open child' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.body.style.overflow).not.toBe('hidden');
});

it('does not confirm a destructive action from a global Enter handler', () => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <ConfirmDialog open title="Delete records" danger onConfirm={onConfirm} onCancel={onCancel} />,
  );
  const cancel = screen.getByRole('button', { name: '取消' });
  expect(document.activeElement).toBe(cancel);
  fireEvent.keyDown(cancel, { key: 'Enter' });
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(cancel);
  expect(onCancel).toHaveBeenCalledTimes(1);
});

it('traps Tab navigation within the visible dialog', () => {
  render(
    <Modal open onOpenChange={vi.fn()} title="Focus">
      <button>First</button>
      <button>Last</button>
    </Modal>,
  );
  const dialog = screen.getByRole('dialog', { name: 'Focus' });
  const first = within(dialog).getByRole('button', { name: 'First' });
  const last = within(dialog).getByRole('button', { name: 'Last' });
  last.focus();
  fireEvent.keyDown(last, { key: 'Tab' });
  expect(document.activeElement).toBe(first);
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(last);
});
