import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SyncAuthModal } from './SyncAuthModal';
import '../../i18n';

const fixture = vi.hoisted(() => ({
  policy: vi.fn(),
  sendCode: vi.fn(),
  register: vi.fn(),
  login: vi.fn(),
  resetPassword: vi.fn(),
  tokenNumber: 0,
}));
vi.mock('../../hooks/useSync', () => ({
  useSyncAuth: () => ({
    loading: false,
    error: null,
    clearError: () => {},
    sendCode: fixture.sendCode,
    register: fixture.register,
    login: fixture.login,
    resetPassword: fixture.resetPassword,
  }),
}));
vi.mock('../../lib/syncApi', () => ({
  getCurrentApiUrl: () => 'https://api.example.com/api',
  syncApi: { getRegistrationPolicy: fixture.policy },
}));
vi.mock('./RegistrationChallenge', () => ({
  RegistrationChallenge: ({
    onToken,
    action,
  }: {
    onToken: (token: string) => void;
    action: string;
  }) => (
    <button
      type="button"
      data-action={action}
      onClick={() => onToken(`token-${++fixture.tokenNumber}`)}
    >
      完成人机验证
    </button>
  ),
}));
beforeEach(() => {
  vi.clearAllMocks();
  fixture.tokenNumber = 0;
  fixture.policy.mockResolvedValue({ registrationEnabled: true, turnstileEnabled: false });
  fixture.sendCode.mockResolvedValue(true);
  fixture.register.mockResolvedValue(false);
  fixture.login.mockResolvedValue(false);
});
afterEach(cleanup);

it('disables registration when closed without blocking existing users from logging in', async () => {
  fixture.policy.mockResolvedValue({ registrationEnabled: false, turnstileEnabled: false });
  render(<SyncAuthModal open onOpenChange={() => {}} />);
  await screen.findByText('服务端暂未开放注册，已有账号可正常登录。');
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: '没有账号？立即注册' }).disabled,
  ).toBe(true);
  fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'user@example.com' } });
  fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'password-123' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: '登录' }));
  await waitFor(() =>
    expect(fixture.login).toHaveBeenCalledWith('user@example.com', 'password-123', undefined),
  );
});

it('requires separate fresh tokens for sending a code, registering, and retrying', async () => {
  fixture.policy.mockResolvedValue({ registrationEnabled: true, turnstileEnabled: true });
  render(<SyncAuthModal open initialMode="register" onOpenChange={() => {}} />);
  await screen.findByText('完成人机验证');
  fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'user@example.com' } });
  const send = screen.getByRole<HTMLButtonElement>('button', { name: '发送验证码' });
  expect(send.disabled).toBe(true);
  fireEvent.click(screen.getByText('完成人机验证'));
  fireEvent.click(send);
  await waitFor(() =>
    expect(fixture.sendCode).toHaveBeenCalledWith('user@example.com', 'register', 'token-1'),
  );
  fireEvent.change(screen.getByLabelText('验证码'), { target: { value: '123456' } });
  fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'password-123' } });
  fireEvent.change(screen.getByLabelText('确认密码'), { target: { value: 'password-123' } });
  fireEvent.click(screen.getByRole('checkbox'));
  const submit = screen.getByRole<HTMLButtonElement>('button', { name: '注册' });
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByText('完成人机验证'));
  fireEvent.click(submit);
  await waitFor(() =>
    expect(fixture.register).toHaveBeenCalledWith(
      'user@example.com',
      'password-123',
      '123456',
      'token-2',
    ),
  );
  await screen.findByText('完成人机验证');
  expect(submit.disabled).toBe(true);
});

it('fails closed on a policy fetch error and allows an explicit retry', async () => {
  fixture.policy.mockRejectedValueOnce(new Error('offline'));
  render(<SyncAuthModal open initialMode="register" onOpenChange={() => {}} />);
  await screen.findByText('无法获取认证设置，请重试。');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '注册' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  await waitFor(() => expect(fixture.policy).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});

it('requires a fresh login token after a failed password and never reuses it for reset', async () => {
  fixture.policy.mockResolvedValue({
    registrationEnabled: false,
    turnstileEnabled: false,
    loginTurnstileEnabled: true,
    resetTurnstileEnabled: true,
  });
  const { rerender } = render(<SyncAuthModal open onOpenChange={() => {}} />);
  const challenge = await screen.findByText('完成人机验证');
  expect(challenge.getAttribute('data-action')).toBe('login');
  fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'user@example.com' } });
  fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'password-123' } });
  fireEvent.click(screen.getByRole('checkbox'));
  const submit = screen.getByRole<HTMLButtonElement>('button', { name: '登录' });
  expect(submit.disabled).toBe(true);
  fireEvent.click(challenge);
  fireEvent.click(submit);
  await waitFor(() =>
    expect(fixture.login).toHaveBeenCalledWith('user@example.com', 'password-123', 'token-1'),
  );
  await waitFor(() => expect(fixture.policy).toHaveBeenCalledTimes(2));
  await screen.findByText('完成人机验证');
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByText('完成人机验证'));
  rerender(<SyncAuthModal open initialMode="reset" onOpenChange={() => {}} />);
  expect((await screen.findByText('完成人机验证')).getAttribute('data-action')).toBe('reset');
  fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'user@example.com' } });
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '发送验证码' }).disabled).toBe(true);
});

it('protects reset email and password submission with independent fresh tokens', async () => {
  fixture.policy.mockResolvedValue({
    registrationEnabled: false,
    turnstileEnabled: false,
    loginTurnstileEnabled: false,
    resetTurnstileEnabled: true,
  });
  fixture.resetPassword.mockResolvedValue(false);
  render(<SyncAuthModal open initialMode="reset" onOpenChange={() => {}} />);
  await screen.findByText('完成人机验证');
  fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'user@example.com' } });
  const send = screen.getByRole<HTMLButtonElement>('button', { name: '发送验证码' });
  expect(send.disabled).toBe(true);
  fireEvent.click(screen.getByText('完成人机验证'));
  fireEvent.click(send);
  await waitFor(() =>
    expect(fixture.sendCode).toHaveBeenCalledWith('user@example.com', 'reset', 'token-1'),
  );
  fireEvent.change(screen.getByLabelText('验证码'), { target: { value: '123456' } });
  fireEvent.change(screen.getByLabelText('新密码'), { target: { value: 'password-123' } });
  fireEvent.change(screen.getByLabelText('确认密码'), { target: { value: 'password-123' } });
  fireEvent.click(screen.getByRole('checkbox'));
  const submit = screen.getByRole<HTMLButtonElement>('button', { name: '重置密码' });
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByText('完成人机验证'));
  fireEvent.click(submit);
  await waitFor(() =>
    expect(fixture.resetPassword).toHaveBeenCalledWith(
      'user@example.com',
      '123456',
      'password-123',
      'token-2',
    ),
  );
  await screen.findByText('完成人机验证');
  expect(submit.disabled).toBe(true);
});

it.each(['login', 'reset'] as const)(
  'blocks %s while authentication policy is unavailable',
  async (mode) => {
    fixture.policy.mockRejectedValue(new Error('offline'));
    render(<SyncAuthModal open initialMode={mode} onOpenChange={() => {}} />);
    await screen.findByText('无法获取认证设置，请重试。');
    fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'user@example.com' } });
    fireEvent.change(screen.getByLabelText(mode === 'login' ? '密码' : '新密码'), {
      target: { value: 'password-123' },
    });
    if (mode === 'reset') {
      fireEvent.change(screen.getByLabelText('验证码'), { target: { value: '123456' } });
      fireEvent.change(screen.getByLabelText('确认密码'), { target: { value: 'password-123' } });
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '发送验证码' }).disabled).toBe(
        true,
      );
    }
    fireEvent.click(screen.getByRole('checkbox'));
    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: mode === 'login' ? '登录' : '重置密码',
      }).disabled,
    ).toBe(true);
  },
);
