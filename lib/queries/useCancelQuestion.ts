import { useCallback } from 'react';

import { apiFetch } from '@/lib/api/client';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/** POST /api/venue/bookings/cancel-question: which of the bookings ask "Who cancelled?". */
export interface CancelQuestionResponse {
  ask_booking_ids: string[];
  /** The question's body for what "We did" would change (card, deposit or both); null when none asks. */
  message?: string | null;
}

/** The server's answer: whether to ask, and its words (null when it sent none). */
export interface CancelQuestionAnswer {
  asks: boolean;
  message: string | null;
}

/** The route takes at most this many ids a request. */
const IDS_PER_REQUEST = 100;

/**
 * Whether cancelling these bookings now asks "Who cancelled?" (web R1125-F4), and the server's
 * words: it asks when any of them would keep its card hold for a late-cancellation fee or a deposit
 * paid online. Asked at the moment of
 * the cancel, so it is right whatever the screen loaded earlier (a deadline can pass while the
 * booking is open). Null when the call fails: the caller then falls back to the booking detail's
 * `cancel_asks_who`.
 */
export async function fetchCancelAsksWho(
  accessToken: string | null,
  bookingIds: readonly string[],
): Promise<CancelQuestionAnswer | null> {
  const ids = [...new Set(bookingIds.filter(Boolean))];
  if (ids.length === 0) return { asks: false, message: null };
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
      if (res.ask_booking_ids.some((id) => chunk.includes(id))) {
        return { asks: true, message: typeof res.message === 'string' && res.message.trim() !== '' ? res.message : null };
      }
    }
    return { asks: false, message: null };
  } catch {
    return null;
  }
}

/** {@link fetchCancelAsksWho} with the signed-in staff member's token. */
export function useCancelAsksWho(): (bookingIds: readonly string[]) => Promise<CancelQuestionAnswer | null> {
  const accessToken = useAccessToken();
  return useCallback((bookingIds) => fetchCancelAsksWho(accessToken, bookingIds), [accessToken]);
}
