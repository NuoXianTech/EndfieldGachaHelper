import { useEffect, useState } from 'react';

let csrfToken = '';
export function setCsrf(value: string) {
  csrfToken = value;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const root = new URL('../api/admin/', window.location.origin + window.location.pathname);

export async function api<T>(
  endpoint: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(new URL(endpoint, root), {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    signal: options.signal,
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      'X-Admin-Request': 'console',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && endpoint !== 'auth/login' && endpoint !== 'auth/session')
      window.dispatchEvent(new Event('admin-session-expired'));
    const message =
      result && typeof result === 'object' && 'message' in result ? result.message : undefined;
    throw new ApiError(
      response.status,
      typeof message === 'string'
        ? message
        : Array.isArray(message)
          ? message.join('；')
          : '请求失败，请稍后重试',
    );
  }
  return result as T;
}
export function useResource<T>(endpoint: string, revision = 0) {
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: string | null }>({
    data: null,
    loading: true,
    error: null,
  });
  useEffect(() => {
    const controller = new AbortController();
    setState({ data: null, loading: true, error: null });
    void api<T>(endpoint, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setState({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setState({
            data: null,
            loading: false,
            error: error instanceof Error ? error.message : '无法加载数据',
          });
      });
    return () => controller.abort();
  }, [endpoint, revision]);
  return state;
}
export const date = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';
export const number = (value: number) => value.toLocaleString('zh-CN');
export function recordDate(value: string): string {
  const timestamp = Number(value);
  if (!value.trim() || !Number.isFinite(timestamp)) return value || '—';
  const parsed = new Date(timestamp < 1e12 ? timestamp * 1000 : timestamp);
  return Number.isFinite(parsed.getTime()) ? date(parsed.toISOString()) : value;
}
