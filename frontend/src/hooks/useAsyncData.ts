import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { ApiError, toApiError } from '../services/api';

interface Result<T> {
  key: string | null;
  data: T | null;
  error: ApiError | null;
}

export interface AsyncData<T> {
  data: T | null;
  error: ApiError | null;
  /** true while the request for the current `key` has not finished */
  loading: boolean;
  reload: () => void;
}

/**
 * Runs `load` whenever `key` changes (or `reload()` is called) and tracks loading / error state.
 * Loading is derived (result key !== current key), so no state is set synchronously inside the
 * effect, and responses from outdated requests are ignored.
 */
export function useAsyncData<T>(load: () => Promise<T>, key: string): AsyncData<T> {
  const [reloadCount, setReloadCount] = useState(0);
  const requestKey = `${key}#${reloadCount}`;
  const [result, setResult] = useState<Result<T>>({ key: null, data: null, error: null });

  const runLoad = useEffectEvent(load);

  useEffect(() => {
    let cancelled = false;
    runLoad().then(
      (data) => {
        if (!cancelled) setResult({ key: requestKey, data, error: null });
      },
      (error: unknown) => {
        if (!cancelled) setResult({ key: requestKey, data: null, error: toApiError(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [requestKey]);

  const reload = useCallback(() => setReloadCount((c) => c + 1), []);

  return {
    data: result.data,
    error: result.key === requestKey ? result.error : null,
    loading: result.key !== requestKey,
    reload,
  };
}
