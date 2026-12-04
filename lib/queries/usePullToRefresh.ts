/**
 * The pull-to-refresh spinner answers a PULL, not every fetch (owner report, 4 Dec 2026).
 *
 * A `RefreshControl` given `query.isRefetching` also spins for the query's own background poll.
 * On a screen that polls, that is a spinner every minute (every 20 seconds on an open sale), and
 * each time the list slides down to make room for it; on iOS it does not always slide back, so the
 * content creeps down the screen. Background refreshes are meant to be invisible.
 *
 * Use this on any screen whose query has a `refetchInterval`: `refreshing` is true only from a pull
 * until the refetch it started settles, whatever the query does on its own.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export function usePullToRefresh(refetch: () => Promise<unknown> | unknown): {
  refreshing: boolean;
  onRefresh: () => void;
} {
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(refetch);
  useEffect(() => {
    latest.current = refetch;
  }, [refetch]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void Promise.resolve()
      .then(() => latest.current())
      .catch(() => undefined)
      .finally(() => {
        if (mounted.current) setRefreshing(false);
      });
  }, []);

  return { refreshing, onRefresh };
}
