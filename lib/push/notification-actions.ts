/**
 * The buttons a staff push offers, and which taps open the booking.
 *
 * The web sends `categoryId: 'booking'` on EVERY staff push (new requests,
 * changes and cancellations alike: `src/lib/communications/staff-push-notification.ts`),
 * so the category may only offer buttons that make sense on all of them. It
 * offers "View" alone. It used to offer "Confirm" too, but that button only
 * opened the booking, so staff tapped it and believed a request was confirmed
 * (codebase health review, 5 Dec 2026, item 3.1).
 *
 * A phone that registered the category under an older build keeps the old
 * buttons until this runs again (each launch re-registers it), so a tap on the
 * old CONFIRM identifier still just opens the booking: harmless, and never a
 * status change.
 */

/** Notification category id the server sets on the push (`categoryId`). */
export const BOOKING_CATEGORY_ID = 'booking';

export const VIEW_ACTION_ID = 'VIEW';
/** Retired button id: still routed (opens the booking only) for phones that registered it. */
export const LEGACY_CONFIRM_ACTION_ID = 'CONFIRM';

export const BOOKING_CATEGORY_ACTIONS = [
  { identifier: VIEW_ACTION_ID, buttonTitle: 'View', options: { opensAppToForeground: true } },
] as const;

/** Whether this notification response should open the booking it carries. */
export function actionOpensBooking(action: string | undefined, defaultActionIdentifier: string): boolean {
  return (
    action === undefined ||
    action === defaultActionIdentifier ||
    action === VIEW_ACTION_ID ||
    action === LEGACY_CONFIRM_ACTION_ID
  );
}
