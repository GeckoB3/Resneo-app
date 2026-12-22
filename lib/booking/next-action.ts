import type { BookingDay } from '@/lib/booking/booking-day';
import type { BookingMoveKind } from '@/lib/booking/move-kind';
import type { BookingStatus } from '@/types/booking-detail';

/**
 * The ONE next step a booking's sheet offers in its primary bar (web UX review DD-16, plan §12.6).
 *
 * The sheet used to show Call, Email, Reschedule, Modify, Rebook and New for client above Start and
 * Check out, so the day's main action needed a scroll. The bar at the bottom of the sheet now holds
 * a single large button that follows the visit through the day:
 *
 *   Booked or Confirmed, before the day ->  Reschedule (UX audit AD-9: a client cannot arrive today for
 *                                          next week, and one slip told the diary they had)
 *   Booked or Confirmed, not arrived   ->  Arrived (Start where Arrived is not offered)
 *   arrived                            ->  Start
 *   started                            ->  Check out when money is owed and checkout is open, else Complete
 *   completed with money owed          ->  Check out
 *
 * Owner decision 7: No-show is NEVER the primary action and is never suggested. It stays with
 * Cancel in the card below. A Pending booking (waiting for a payment or a card) has no primary
 * either: Accept stays in the card, where its unpaid guard explains what accepting means.
 *
 * Start and Complete belong to each service of a multi-service visit (web #187, the visit's rows in
 * `VisitSummary`), so for a visit the bar offers only the visit-wide steps: Arrived and Check out.
 * That is what stopped the old bar (removed 2026-09-10) from starting only one service of a visit.
 */
export type NextAction =
  | { kind: 'arrived'; label: string }
  | { kind: 'reschedule'; label: string }
  | { kind: 'status'; target: Extract<BookingStatus, 'Seated' | 'Completed'>; label: string }
  | { kind: 'checkout'; label: string }
  | { kind: 'take_payment'; label: string };

export const NEXT_ACTION_COPY = {
  arrived: 'Arrived',
  reschedule: 'Reschedule',
  move: 'Move',
  checkout: 'Check out',
  takePayment: 'Take payment',
  more: 'More',
  moreHint: 'Shows the other actions for this booking',
  close: 'Close',
} as const;

export interface NextActionInput {
  /** The status the header acts from (a visit's derived status, `visitLifecycleStatus`). */
  status: BookingStatus | string;
  /**
   * The card's forward status action from `bookingDetailActions`, already filtered for a visit
   * (Start and Complete are absent for a multi-service visit). Null when there is none.
   */
  primaryStatus: { target: BookingStatus; label: string } | null;
  /** This person may change the booking (the link's grant and their diary both). */
  canChange: boolean;
  /** Whether the sheet offers the Arrived toggle at all (not for walk-ins, tables or a started visit). */
  arrivedOffered: boolean;
  arrived: boolean;
  /** The booking's day against the venue's today: Arrived and Start are for the day itself. */
  day: BookingDay;
  /** How this booking is moved, or null when it is not (`bookingMoveKind`). */
  moveKind: BookingMoveKind | null;
  /** Checkout is on (POS) for this booking. */
  posCheckout: boolean;
  /** "Take payment" is offered (no POS). */
  canTakePayment: boolean;
  /** A balance is still owed on the booking. */
  moneyOwed: boolean;
}

/** Money owed on the booking, as the sheet reads it: a positive balance on a live, unpaid booking. */
export function bookingMoneyOwed(booking: {
  status: string;
  balance_due_pence?: number | null;
  payment_state?: string | null;
}): boolean {
  if (booking.status === 'Cancelled' || booking.status === 'No-Show') return false;
  if (booking.payment_state === 'paid') return false;
  return typeof booking.balance_due_pence === 'number' && booking.balance_due_pence > 0;
}

function checkoutStep(input: NextActionInput): NextAction | null {
  if (!input.moneyOwed) return null;
  if (input.posCheckout) return { kind: 'checkout', label: NEXT_ACTION_COPY.checkout };
  if (input.canTakePayment) return { kind: 'take_payment', label: NEXT_ACTION_COPY.takePayment };
  return null;
}

export function resolveNextAction(input: NextActionInput): NextAction | null {
  if (!input.canChange) return null;
  const primary = input.primaryStatus;
  switch (input.status) {
    case 'Booked':
    case 'Confirmed': {
      if (input.day === 'before') {
        if (!input.moveKind) return null;
        return {
          kind: 'reschedule',
          label: input.moveKind === 'reschedule' ? NEXT_ACTION_COPY.reschedule : NEXT_ACTION_COPY.move,
        };
      }
      if (input.arrivedOffered && !input.arrived) return { kind: 'arrived', label: NEXT_ACTION_COPY.arrived };
      if (primary?.target === 'Seated') return { kind: 'status', target: 'Seated', label: primary.label };
      return null;
    }
    case 'Seated':
    case 'Started': {
      const checkout = checkoutStep(input);
      if (checkout) return checkout;
      if (primary?.target === 'Completed') return { kind: 'status', target: 'Completed', label: primary.label };
      return null;
    }
    case 'Completed':
      return checkoutStep(input);
    // Pending waits for a payment or a card; Cancelled and No-Show have nothing next.
    default:
      return null;
  }
}
