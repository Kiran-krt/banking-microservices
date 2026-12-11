import { useCallback, useRef } from 'react';
import { newIdempotencyKey } from '../services/api';
import { keepKeyForRetry } from '../services/transactionService';

/**
 * One Idempotency-Key per user action.
 *  - key():        the current key (created on first use)
 *  - settle(err):  call after the request; keeps the key only when the outcome is unknown (retry-safe)
 *  - reset():      call when the user changes the form (it is a new action)
 */
export function useIdempotencyKey() {
  const ref = useRef<string | null>(null);
  const key = useCallback(() => {
    ref.current ??= newIdempotencyKey();
    return ref.current;
  }, []);
  const reset = useCallback(() => {
    ref.current = null;
  }, []);
  const settle = useCallback((error?: unknown) => {
    if (!error || !keepKeyForRetry(error)) ref.current = null;
  }, []);
  return { key, reset, settle };
}
