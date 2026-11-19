import { useCallback, useRef, useState } from "react";

/**
 * Wraps a save call that can fail silently: `useApi().call()` returns `null`
 * on a GraphQL or network error rather than throwing (D-5) — a naive
 * try/catch around it never sees that failure, and the optimistic state on
 * screen just sticks. `save` treats a null result as a failure; `retry`
 * re-runs the same call, for `NotSavedLine`'s **Try again**.
 */
export function useRetryableSave<T = unknown>() {
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const lastSave = useRef<(() => Promise<T | null>) | null>(null);

  const save = useCallback(async (fn: () => Promise<T | null>): Promise<T | null> => {
    lastSave.current = fn;
    setSaving(true);
    try {
      const result = await fn();
      setFailed(result === null);
      return result;
    } finally {
      setSaving(false);
    }
  }, []);

  const retry = useCallback(async (): Promise<T | null> => {
    if (!lastSave.current) return null;
    return save(lastSave.current);
  }, [save]);

  const clear = useCallback(() => setFailed(false), []);

  return { save, retry, clear, failed, saving };
}
