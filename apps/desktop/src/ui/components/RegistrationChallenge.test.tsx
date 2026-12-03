import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RegistrationChallenge } from './RegistrationChallenge';
import '../../i18n';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function message(frame: HTMLIFrameElement, token: string, overrides: MessageEventInit = {}) {
  const url = new URL(frame.src);
  const channel = new URLSearchParams(url.hash.slice(1)).get('channel');
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: url.origin,
        source: frame.contentWindow,
        data: { type: 'efgh-turnstile', channel, token, error: false },
        ...overrides,
      }),
    );
  });
}

it('only accepts tokens from the active server frame and matching channel', () => {
  const token = vi.fn();
  render(
    <RegistrationChallenge
      action="register"
      apiUrl="https://api.example.com/prefix/api"
      onToken={token}
    />,
  );
  expect(screen.queryByRole('button')).toBeNull();
  const frame = screen.getByTitle<HTMLIFrameElement>('人机验证');
  expect(new URL(frame.src).pathname).toBe('/prefix/api/auth/turnstile');
  message(frame, 'forged', { origin: 'https://attacker.invalid' });
  message(frame, 'forged', { source: window });
  message(frame, 'forged', { data: { type: 'efgh-turnstile', channel: 'wrong', token: 'forged' } });
  message(frame, 'x'.repeat(2049));
  expect(token).not.toHaveBeenCalled();
  message(frame, 'valid');
  expect(token).toHaveBeenLastCalledWith('valid');
  expect(screen.queryByRole('button')).toBeNull();
});

it('clears expired tokens and ignores messages from a replaced frame after retry', () => {
  vi.useFakeTimers();
  const token = vi.fn();
  render(
    <RegistrationChallenge
      action="register"
      apiUrl="https://api.example.com/api"
      onToken={token}
    />,
  );
  const old = screen.getByTitle<HTMLIFrameElement>('人机验证');
  const oldWindow = old.contentWindow;
  const oldChannel = new URLSearchParams(new URL(old.src).hash.slice(1)).get('channel');
  message(old, 'valid');
  act(() => {
    vi.advanceTimersByTime(290_000);
  });
  expect(token).toHaveBeenLastCalledWith('');
  expect(screen.getByRole('alert').textContent).toContain('已过期');
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  const next = screen.getByTitle<HTMLIFrameElement>('人机验证');
  const calls = token.mock.calls.length;
  message(next, 'stale', {
    source: oldWindow,
    data: { type: 'efgh-turnstile', channel: oldChannel, token: 'stale' },
  });
  expect(token.mock.calls).toHaveLength(calls);
  message(next, 'new');
  expect(token).toHaveBeenLastCalledWith('new');
  cleanup();
  act(() => {
    vi.advanceTimersByTime(300_000);
  });
  expect(token).toHaveBeenLastCalledWith('new');
});

it('surfaces a blocked challenge page and supports reloading', () => {
  vi.useFakeTimers();
  render(
    <RegistrationChallenge
      action="register"
      apiUrl="https://api.example.com/api"
      onToken={vi.fn()}
    />,
  );
  act(() => {
    vi.advanceTimersByTime(30_000);
  });
  expect(screen.getByRole('alert').textContent).toContain('请重试');
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
});
