'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

/*
  A small data-fetching hook.

  Deliberately not a cache library. The console's data is either realtime — and
  therefore pushed over the socket, not polled — or it is a report the user
  explicitly asked to see. Neither benefits from a client-side cache, and adding
  one would mean reasoning about invalidation on every socket event.

  What this does provide is the three things every screen here needs: in-flight
  state, a readable error, and an out-of-band refetch that socket handlers can
  call.
*/

export interface QueryState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** True on a refetch while previous data is still on screen. */
  refreshing: boolean;
  refetch: () => Promise<void>;
  setData: (updater: T | ((prev: T | null) => T | null)) => void;
}

export function useQuery<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: unknown[] = [],
  options: { enabled?: boolean; pollMs?: number } = {},
): QueryState<T> {
  const { enabled = true, pollMs } = options;

  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const hasData = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);

  const run = useCallback(async () => {
    // A new request supersedes the one in flight; without this, a fast filter
    // change can let a stale response land last and win.
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    if (hasData.current) setRefreshing(true);
    else setLoading(true);

    try {
      const result = await fetcherRef.current(controller.signal);
      if (controller.signal.aborted) return;
      setData(result);
      setError(null);
      hasData.current = true;
    } catch (err) {
      if (controller.signal.aborted || (err as Error)?.name === 'AbortError') return;
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not load this. Check that the API is running.',
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void run();
    return () => controllerRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, run, ...deps]);

  useEffect(() => {
    if (!enabled || !pollMs) return;
    const timer = setInterval(() => void run(), pollMs);
    return () => clearInterval(timer);
  }, [enabled, pollMs, run]);

  const patch = useCallback((updater: T | ((prev: T | null) => T | null)) => {
    setData((prev) => (typeof updater === 'function' ? (updater as (p: T | null) => T | null)(prev) : updater));
  }, []);

  return { data, error, loading, refreshing, refetch: run, setData: patch };
}

/**
 * Debounces a value. Used for search inputs, so typing does not fire a request
 * per keystroke.
 */
export function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
