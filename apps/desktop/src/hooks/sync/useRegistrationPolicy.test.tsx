import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useRegistrationPolicy } from './useRegistrationPolicy';

const fixture = vi.hoisted(() => ({ url: 'https://first.example/api', getPolicy: vi.fn() }));
vi.mock('../../lib/syncApi', () => ({
  getCurrentApiUrl: () => fixture.url,
  syncApi: { getRegistrationPolicy: fixture.getPolicy },
}));
beforeEach(() => {
  vi.clearAllMocks();
  fixture.url = 'https://first.example/api';
});
afterEach(cleanup);

it('ignores a stale server response after changing API address and aborts the old request', async () => {
  let resolveOld!: (value: { registrationEnabled: boolean; turnstileEnabled: boolean }) => void;
  const oldRequest = new Promise<{ registrationEnabled: boolean; turnstileEnabled: boolean }>(
    (resolve) => {
      resolveOld = resolve;
    },
  );
  fixture.getPolicy.mockReturnValueOnce(oldRequest);
  fixture.getPolicy.mockResolvedValueOnce({ registrationEnabled: false, turnstileEnabled: false });
  const { result, rerender, unmount } = renderHook(useRegistrationPolicy);
  expect(result.current.loading).toBe(true);
  const oldSignal = fixture.getPolicy.mock.calls[0]?.[0] as AbortSignal;
  fixture.url = 'https://second.example/api';
  rerender();
  expect(oldSignal.aborted).toBe(true);
  await waitFor(() => expect(result.current.policy?.registrationEnabled).toBe(false));
  await act(async () => {
    resolveOld({ registrationEnabled: true, turnstileEnabled: false });
    await oldRequest;
  });
  expect(result.current.policy?.registrationEnabled).toBe(false);
  const lastSignal = fixture.getPolicy.mock.calls[1]?.[0] as AbortSignal;
  unmount();
  expect(lastSignal.aborted).toBe(true);
});

it('invalidates an old policy while refreshing and fails closed on refresh failure', async () => {
  fixture.getPolicy.mockResolvedValueOnce({ registrationEnabled: true, turnstileEnabled: true });
  fixture.getPolicy.mockRejectedValueOnce(new Error('offline'));
  const { result } = renderHook(useRegistrationPolicy);
  await waitFor(() => expect(result.current.policy?.turnstileEnabled).toBe(true));
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });
  expect(fixture.getPolicy).toHaveBeenCalledTimes(1);
  expect(result.current.policy?.turnstileEnabled).toBe(true);
  act(() => result.current.refresh());
  expect(result.current.policy).toBeNull();
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.error).toContain('无法获取'));
  expect(result.current.policy).toBeNull();
  expect(result.current.loading).toBe(false);
});
