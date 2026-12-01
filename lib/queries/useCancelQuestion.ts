import { useCallback } from 'react';

import { apiFetch } from '@/lib/api/client';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/** POST /api/venue/bookings/cancel-question: which of the bookings ask "Who cancelled?". */
export interface CancelQuestionResponse {
  ask_booking_ids: string[];
}

/** The route takes at most this many ids a request. */
const IDS_PER_REQUEST = 100;

/**
 * Whether cancelling these bookings now asks "Who cancelled?" (web R1125-F4): the server says so
 * when any of them would keep its card hold for a late-cancellation fee. Asked at the moment of
 * the cancel, so it is right whatever the screen loaded earlier (a deadline can pass while the
 * booking is open). Null when the call fails: the caller then falls back to the booking detail's
 * `cancel_asks_who`.
 */
export async function fetchCancelAsksWho(
  accessToken: string | null,
  bookingIds: readonly string[],
): Promise<boolean | null> {
  const ids = [...new Set(bookingIds.filter(Boolean))];
  if (ids.length === 0) return false;
  if (!accessToken) return null;
  try {
    for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
      const chunk = ids.slice(i, i + IDS_PER_REQUEST);
      const res = await apiFetch<CancelQuestionResponse>('/api/venue/bookings/cancel-question', {
        accessToken,
        method: 'POST',
        body: JSON.stringify({ booking_ids: chunk }),
      });
      if (!Array.isArray(res?.ask_booking_ids)) return null;
      if (res.ask_booking_ids.some((id) => chunk.includes(id))) return true;
    }
    return false;
  } catch {
    return null;
  }
}

/** {@link fetchCancelAsksWho} with the signed-in staff member's token. */
export function useCancelAsksWho(): (bookingIds: readonly string[]) => Promise<boolean | null> {
  const accessToken = useAccessToken();
  return useCallback((bookingIds) => fetchCancelAsksWho(accessToken, bookingIds), [accessToken]);
}
