/**
 * Cancelling one service of a visit, or every service the client has with this business on it
 * (split-visit plan 7.7, G17; web `ExpandedBookingContent` `cancelScope`).
 *
 * `PATCH /api/venue/bookings/{id}` with `{ status: 'Cancelled' }` cancels every live service of the
 * visit at this business, as it always has. With `cancel_scope: 'service'` it cancels that one
 * service only: it refunds that service's share under the policy, sends one notice, offers the time
 * to the waitlist, and stamps a `cancellation_action_id`, so a later Reinstate brings back only what
 * that cancel took. "Book again on the other calendar, then cancel this one" always cancels just
 * the one service.
 */
import type { BookingStatusChange } from '@/lib/queries/useBookingMutations';
import type { BookingStatus } from '@/types/booking-detail';

/** `service`: this service only. `part`: every live service of the visit at this business. */
export type CancelScope = 'service' | 'part';

/**
 * Who cancelled, as staff answered "Who cancelled?" (web R1125-F4, owner 1 Dec 2026). Asked only
 * when the server says so: a cancel past the deadline that would keep the card hold or a deposit
 * paid online. `client` keeps the fee chargeable (it appears in Fees to charge); `business` releases
 * the card and refunds a deposit the client paid online in full. Not sent, the server does as
 * before.
 */
export type CancelledBy = 'client' | 'business';

/**
 * The question's words (web `WHO_CANCELLED_COPY`). The body comes from the server, fitted to what
 * applies (card, deposit or both); this one is shown only when neither the question route nor the
 * booking detail sent one (the card case, as older servers meant).
 */
export const WHO_CANCELLED_TITLE = 'Who cancelled?';
export const WHO_CANCELLED_MESSAGE =
  "This is inside the cancellation notice. If the client cancelled, the late-cancellation fee can still be charged. If you cancelled, the client's card is released.";
export const WHO_CANCELLED_CLIENT_LABEL = 'The client';
export const WHO_CANCELLED_BUSINESS_LABEL = 'We did';
export const WHO_CANCELLED_BACK_LABEL = 'Go back';

/** The body of a status change on `PATCH /api/venue/bookings/{id}`. */
export function bookingStatusPatchBody(input: {
  status: BookingStatus;
  acceptUnpaid?: boolean;
  cancelScope?: CancelScope | null;
  cancelledBy?: CancelledBy | null;
  /** Hold the client's cancellation message for the undo window (DD-3); see `lib/booking/status-undo.ts`. */
  deferNotification?: boolean;
}): {
  status: BookingStatus;
  accept_unpaid?: true;
  cancel_scope?: 'service';
  cancelled_by?: CancelledBy;
  defer_cancellation_guest_notification?: true;
} {
  return {
    status: input.status,
    ...(input.acceptUnpaid ? { accept_unpaid: true as const } : {}),
    // Only a cancel has a scope, and only the narrow one is sent: without it the server cascades.
    ...(input.status === 'Cancelled' && input.cancelScope === 'service'
      ? { cancel_scope: 'service' as const }
      : {}),
    // Only a cancel that asked "Who cancelled?" says who did.
    ...(input.status === 'Cancelled' && input.cancelledBy ? { cancelled_by: input.cancelledBy } : {}),
    // Only a cancel holds its message; an older server ignores the flag and sends it at once.
    ...(input.status === 'Cancelled' && input.deferNotification
      ? { defer_cancellation_guest_notification: true as const }
      : {}),
  };
}

/**
 * What a host passes to `useUpdateBookingStatus` for a status change from the booking panel: the
 * narrow cancel when it was asked for, the unpaid acknowledgement on its replay, else the bare
 * status.
 */
export function bookingStatusChange(
  status: BookingStatus,
  options: {
    acceptUnpaid?: boolean;
    cancelScope?: CancelScope | null;
    cancelledBy?: CancelledBy | null;
    /** Hold the client's cancellation message while Undo is offered (DD-3). */
    deferNotification?: boolean;
  } = {},
): BookingStatusChange {
  if (status === 'Cancelled' && (options.cancelScope === 'service' || options.cancelledBy || options.deferNotification)) {
    return {
      status: 'Cancelled',
      ...(options.cancelScope === 'service' ? { cancel_scope: 'service' as const } : {}),
      ...(options.cancelledBy ? { cancelled_by: options.cancelledBy } : {}),
      ...(options.deferNotification ? { defer_cancellation_guest_notification: true as const } : {}),
    };
  }
  return options.acceptUnpaid ? { status, accept_unpaid: true } : status;
}

/** Statuses that are no longer the visit's to cancel (web: Cancelled, No-Show and Completed). */
const NOT_CANCELLABLE = new Set(['Cancelled', 'No-Show', 'Completed']);

/** How many services of the visit at this business are still live, so a cancel can ask which. */
export function liveVisitServiceCount(rows: readonly { status?: string | null }[]): number {
  return rows.filter((r) => !NOT_CANCELLABLE.has(String(r.status ?? ''))).length;
}

/**
 * The bookings a cancel will cancel, for "Who cancelled?" (web R1125-F4): this one alone for one
 * service (or a booking that is not a visit), else every live service of the visit with this
 * business, any of whose card holds may be kept.
 */
export function cancelQuestionBookingIds(
  bookingId: string,
  scope: CancelScope | null,
  visitRows: readonly { id: string; status?: string | null }[] | null,
): string[] {
  if (scope === 'service' || !visitRows) return [bookingId];
  const live = visitRows.filter((r) => !NOT_CANCELLABLE.has(String(r.status ?? ''))).map((r) => r.id);
  return [...new Set([bookingId, ...live])];
}

/** "Cancel just Brow Wax, or every service QA Client has with you on this visit?" */
export function cancelScopeQuestion(serviceName: string | null | undefined, guestName: string | null | undefined): string {
  const service = serviceName?.trim() || 'this service';
  const guest = guestName?.trim() || 'the client';
  return `Cancel just ${service}, or every service ${guest} has with you on this visit?`;
}

export const CANCEL_THIS_SERVICE_LABEL = 'Cancel this service';
export const CANCEL_ALL_WITH_US_LABEL = 'Cancel all with us';
