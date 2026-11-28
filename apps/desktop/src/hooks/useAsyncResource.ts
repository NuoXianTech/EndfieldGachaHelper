import { useCallback, useEffect, useRef, useState } from 'react';

/** Associate async results with their input, and ignore superseded requests. */
export function useAsyncResource<T>(key: string | null, load: () => Promise<T>) {
  const [result, setResult] = useState<{
    key: string;
    data: T | null;
    error: string | null;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const requestId = useRef<object | null>(null);
  const activeKey = useRef<string | null>(null);

  useEffect(() => {
    const request = {};
    requestId.current = request;
    activeKey.current = key;
    if (key === null) return;
    let disposed = false;
    void load().then(
      (data) => {
        if (!disposed && request === requestId.current) {
          setResult({ key, data, error: null });
          setRefreshing(false);
        }
      },
      (error) => {
        if (!disposed && request === requestId.current) {
          setResult({
            key,
            data: null,
            error: error instanceof Error ? error.message : String(error),
          });
          setRefreshing(false);
        }
      },
    );
    return () => {
      disposed = true;
      activeKey.current = null;
      requestId.current = null;
    };
  }, [key, load]);

  const refresh = useCallback(async () => {
    if (key === null || activeKey.current !== key) return;
    const request = {};
    requestId.current = request;
    setRefreshing(true);
    try {
      const data = await load();
      if (request === requestId.current) setResult({ key, data, error: null });
    } catch (error) {
      if (request === requestId.current)
        setResult({
          key,
          data: null,
          error: error instanceof Error ? error.message : String(error),
        });
    } finally {
      if (request === requestId.current) setRefreshing(false);
    }
  }, [key, load]);

  const current = key !== null && result?.key === key ? result : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: key !== null && (current === null || refreshing),
    refresh,
  };
}
