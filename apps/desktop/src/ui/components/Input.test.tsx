import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Input } from './Input';

afterEach(cleanup);
it('associates labels and validation messages while preserving supplied descriptions', () => {
  const view = render(<Input label="邮箱" error="格式不正确" aria-describedby="help" />);
  const input = screen.getByRole('textbox', { name: '邮箱' });
  expect(input.getAttribute('aria-invalid')).toBe('true');
  const descriptions = input.getAttribute('aria-describedby')!.split(' ');
  expect(descriptions).toContain('help');
  expect(document.getElementById(descriptions[1]!)?.textContent).toBe('格式不正确');
  view.rerender(<Input label="邮箱" hint="用于接收验证码" disabled />);
  expect(input.getAttribute('aria-invalid')).toBeNull();
  expect((input as HTMLInputElement).disabled).toBe(true);
  expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe(
    '用于接收验证码',
  );
});
