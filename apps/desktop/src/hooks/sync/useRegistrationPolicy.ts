import { useCallback, useEffect, useState } from 'react';
import type { RegistrationPolicy } from '@efgachahelper/shared';
import { getCurrentApiUrl, syncApi } from '../../lib/syncApi';

export function useRegistrationPolicy() {
  const apiUrl = getCurrentApiUrl();
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify([apiUrl, revision]);
  const [state, setState] = useState<{
    key: string;
    policy: RegistrationPolicy | null;
    error: string;
  } | null>(null);
  const refresh = useCallback(() => setRevision((value) => value + 1), [setRevision]);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    let active = true;
    void syncApi
      .getRegistrationPolicy(controller.signal)
      .then((policy) => {
        if (active) setState({ key, policy, error: '' });
      })
      .catch(() => {
        if (active)
          setState({
            key,
            policy: null,
            error: '无法获取认证设置，请重试。',
          });
      })
      .finally(() => clearTimeout(timeout));
    // Focusing the Turnstile iframe and returning to the form must not discard its token.
    const visible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
      document.removeEventListener('visibilitychange', visible);
    };
  }, [key, refresh]);
  const current = state?.key === key ? state : null;
  return {
    policy: current?.policy ?? null,
    error: current?.error ?? '',
    loading: !current,
    refresh,
    apiUrl,
    revision,
  };
}
