import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type { ApiCardState } from '@/lib/booking/card-hold';
import type { BookingsListResponse } from '@/types/booking-list';

type UseBookingsRangeOptions = {
  /** Inclusive range start (YYYY-MM-DD). */
  from: string;
  /** Inclusive range end (YYYY-MM-DD). */
  to: string;
  enabled?: boolean;
  /**
   * Card on file (plan §6.4): only bookings in this card state, filtered by the server
   * (`?card_state=`), so a long "from today onwards" range stays small. An older server ignores it;
   * the screen filters again on the rows.
   */
  cardState?: ApiCardState | null;
  /**
   * PERF-2: at most this many rows, earliest first (`?limit=`); the reply says `truncated` when the
   * range holds more, and the screen raises the limit to load more. An older server ignores it.
   */
  limit?: number;
};

/**
 * Loads bookings for a date range from GET /api/venue/bookings/list.
 *
 * NOTE: we deliberately do NOT pass `view=calendar` here. The list route strips
 * Cancelled rows from `view=calendar` responses unless a `status=Cancelled`
 * param is also sent — and since the app filters by status client-side, that
 * would make the Cancelled filter permanently empty in week/month/custom scope.
 * The full list shape is a superset of the calendar fields, so nothing else
 * changes. (Web's own range fetch also omits `view=calendar`.)
 */
export function useBookingsRange(options: UseBookingsRangeOptions) {
  const accessToken = useAccessToken();
  const { from, to } = options;
  const cardState = options.cardState ?? null;
  const limit = options.limit ?? null;
  const queryEnabled =
    (options.enabled ?? true) && isBackendConfigured() && accessToken !== null;

  return useQuery({
    queryKey: [
      ...queryKeys.bookings.range(accessToken, from, to),
      ...(cardState ? [cardState] : []),
      ...(limit ? [{ limit }] : []),
    ],
    enabled: queryEnabled,
    // Keep the prior range's data on screen while the next loads, so stepping
    // week→week (or to a cached-then-stale range) dims instead of flashing a full
    // skeleton. `isFetching` still signals the in-flight refresh.
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<BookingsListResponse> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      const params = new URLSearchParams({
        from,
        to,
      });
      if (cardState) params.set('card_state', cardState);
      if (limit) params.set('limit', String(limit));
      return apiFetch<BookingsListResponse>(`/api/venue/bookings/list?${params}`, {
        accessToken,
      });
    },
  });
}
