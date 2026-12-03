import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { queryKeys } from '@/lib/queries/keys';

/**
 * Pull to refresh on a booking's detail (AP-10): reads the booking again (its timeline, messages
 * and payments ride on the detail) and the rest of its visit. `refreshing` is this pull's own, so
 * a background refetch never shows the spinner.
 */
export function useBookingDetailRefresh(refetch: () => Promise<unknown>) {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void Promise.allSettled([
      refetch(),
      queryClient.invalidateQueries({ queryKey: [...queryKeys.bookings.all(), 'groupVisit'] }),
      queryClient.invalidateQueries({ queryKey: ['visit-partner-lines'] }),
    ]).finally(() => setRefreshing(false));
  }, [refetch, queryClient]);
  return { refreshing, onRefresh };
}
