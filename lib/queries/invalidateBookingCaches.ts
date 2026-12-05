import type { QueryClient } from '@tanstack/react-query';

import { invalidateAppointmentAvailability } from '@/lib/queries/invalidateAvailability';
import { queryKeys } from '@/lib/queries/keys';

/**
 * The ONE refresh after a booking changes (codebase health review, 5 Dec 2026, item 3.7).
 *
 * Everything a write to a booking can have changed: its lists, ranges and detail, the diary
 * (calendar and linked calendars), Today, clients, the schedule feed, the waitlist, a visit's other
 * businesses, the bell, the fee and deposit cards, and which slots are free. Every booking write
 * calls this, then adds any keys of its own (a create also refreshes the events and resources
 * screens, for example).
 *
 * Before it was the one path, writes refreshed their own pick of keys, and 13 refreshed the
 * booking lists but not the diary: undoing an import left the calendar showing the removed
 * bookings until its next poll. `lib/queries/booking-cache-refresh.guard.test.ts` fails when a file
 * invalidates `queryKeys.bookings` itself.
 *
 * `queryKeys.bookings.all()` already covers every booking's detail and the group-visit query, so
 * one call answers for a whole visit or a bulk change; `bookingId` is optional for writes that
 * change bookings without naming one (an import undo, a card stopped).
 */
export function invalidateBookingCaches(
  queryClient: QueryClient,
  accessToken?: string | null,
  bookingId?: string | null,
): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.all() });
  if (bookingId) {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.detail(accessToken ?? null, bookingId),
    });
  }
  void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.guests.all() });
  // Keep the calendar grid in sync after status/reschedule changes.
  void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() });
  // A partner's booking, edited through the same routes from an editable
  // linked column (web `linkedColumnUsesNativeGrid`), is drawn from the linked
  // feed; refresh it too so the diary and the partner's card agree.
  void queryClient.invalidateQueries({ queryKey: queryKeys.linkedCalendar.all() });
  // A booking can be surfaced via the schedule feed (class/event/resource rosters)
  // or originate from a waitlist offer — refresh those so a status change made from
  // the detail sheet doesn't leave a stale roster/waitlist row during a polling gap.
  void queryClient.invalidateQueries({ queryKey: queryKeys.schedule.all() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.waitlist.all() });
  // A visit across businesses lists the other businesses' services read-only; a move of every
  // business's services (or a part cancelled) changes them, so they are read again too. Found
  // 2026-11-04 on the phone: after "Move every business's services together" the card kept the
  // partner's old time.
  void queryClient.invalidateQueries({ queryKey: ['visit-partner-lines'] });
  // The bell's Bookings tab lists cancellations and moves: one made from a row's booking shows
  // there on the way back.
  void queryClient.invalidateQueries({ queryKey: queryKeys.bookingActivity.all() });
  // Today's "Fees to charge" card: a charge, a waive or a status change can add a fee to it or
  // take one off.
  void queryClient.invalidateQueries({ queryKey: queryKeys.feesToCharge.all() });
  // Today's "waiting for payment" card: a link sent, a deposit paid, waived or kept, or a status
  // change moves a booking on or off it.
  void queryClient.invalidateQueries({ queryKey: queryKeys.depositsWaiting.all() });
  // A moved/resized/cancelled booking changes which slots are free.
  invalidateAppointmentAvailability(queryClient);
}

/**
 * Mark one booking's detail stale, for a caller that already ran {@link invalidateBookingCaches}
 * once for a change touching several bookings (a bar action across a visit's segments).
 */
export function invalidateBookingDetail(
  queryClient: QueryClient,
  accessToken: string | null,
  bookingId: string,
): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.detail(accessToken, bookingId) });
}
