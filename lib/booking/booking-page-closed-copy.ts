// GENERATED from the web's src/lib/booking/booking-page-closed-copy.ts by `npm run copy:shared` in the web repo.
// Do not edit by hand: change the web file and run the script, which also updates booking-page-closed-copy.sha256
// here, which booking-page-closed-copy.sync.test.ts checks.
// ---- copied from the web below this line ----
/**
 * The words for "Booking page closed" (`venues.booking_page_closed`): the switch at the top of
 * Settings, Booking Page, the closed page guests see, and the refusals. The app's Booking settings screen reads the same
 * sentences: its `lib/booking/booking-page-closed-copy.ts` is generated from this file by
 * `npm run copy:shared` (scripts/copy-shared.mjs), so it imports nothing. Edit here, then run it.
 */

export const BOOKING_PAGE_CLOSED_SETTING_EYEBROW = 'Booking page';
export const BOOKING_PAGE_CLOSED_SETTING_TITLE = 'Close your booking page';
export const BOOKING_PAGE_CLOSED_SETTING_DESCRIPTION =
  'For businesses that book every appointment themselves. Clients who visit your booking page see your contact details instead of times to book, and cannot make new bookings online. Clients who already have an appointment can still change or cancel it from the link in their confirmation, and your team books clients in as normal.';
export const BOOKING_PAGE_CLOSED_SETTING_LABEL = 'Booking page closed: only clients with a booking can make changes';
export const BOOKING_PAGE_CLOSED_SETTING_ALSO =
  'While it is closed, your business is not listed on the ResNeo marketplace, search engines are asked not to show your booking page, and your waitlist takes no new requests.';
/** Under the switch when Client self-reschedule is off: clients can cancel but not move. */
export const BOOKING_PAGE_CLOSED_SELF_RESCHEDULE_OFF =
  'Client self-reschedule is off, so clients can cancel from their link but not change the time. Switch it on under Optional booking features to let them move their appointment.';

export const BOOKING_PAGE_CLOSED_IN_COLLECTIVE_MESSAGE =
  'Your booking page cannot be closed while your business is part of a collective, because clients book through the collective’s shared booking page.';

/** The question before closing. */
export const BOOKING_PAGE_CLOSED_CONFIRM_TITLE = 'Close your booking page?';
export const BOOKING_PAGE_CLOSED_CONFIRM_MESSAGE =
  'Clients will no longer be able to book online. Anyone who opens your booking page or booking link will see your contact details instead.\n\nClients who already have an appointment can still use the link in their confirmation. You can open your booking page again at any time.';
export const BOOKING_PAGE_CLOSED_CONFIRM_LABEL = 'Close booking page';

/** Joining or starting a collective while the booking page is closed (review 14 Dec 2026). */
export const BOOKING_PAGE_CLOSED_JOIN_MESSAGE =
  'Your booking page is closed. Open it again in Settings, under Close your booking page, before joining a collective, because clients book through the collective’s shared booking page.';
export const BOOKING_PAGE_CLOSED_CREATE_MESSAGE =
  'Your booking page is closed. Open it again in Settings, under Close your booking page, before starting a collective, because clients book through the collective’s shared booking page.';

export const BOOKING_PAGE_CLOSED_SAVED_ON = 'Booking page closed. Clients now see your contact details instead.';
export const BOOKING_PAGE_CLOSED_SAVED_OFF = 'Booking page open. Clients can book online again.';

/** Under the switch while the page is closed. */
export const BOOKING_PAGE_CLOSED_NOTICE =
  'Your booking page is closed. Clients see your contact details instead of times to book. You can still design it, ready for when you open it again.';

/** The closed page guests see. */
export function bookingPageClosedTitle(venueName: string | null | undefined): string {
  const name = venueName?.trim();
  return name ? `${name} takes bookings directly` : 'This business takes bookings directly';
}
export const BOOKING_PAGE_CLOSED_GUEST_BODY =
  'Online booking is not available here. To make an appointment, please get in touch.';
export const BOOKING_PAGE_CLOSED_GUEST_EXISTING =
  'Already have an appointment? Use the link in your confirmation email or text message to change or cancel it.';
/** The closed page's links to what stays open, and for a lost confirmation link (review 15 Dec 2026). */
export const BOOKING_PAGE_CLOSED_GUEST_SHOP = 'Shop online';
export const BOOKING_PAGE_CLOSED_GUEST_VOUCHERS = 'Buy a gift voucher';
export const BOOKING_PAGE_CLOSED_GUEST_LOST_LINK = 'Can’t find your link? Get a new one';
