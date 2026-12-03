import type { Href } from 'expo-router';

/**
 * Where a booking or client link lands on a wide tablet (AP-12): the tab that holds the list, with
 * the item chosen, so it opens beside the list instead of as a page of its own. The tabs read the
 * param once and strip it (Appointments has always read `openBooking`; Clients reads `openClient`).
 */
export function bookingSplitHref(bookingId: string): Href {
  return { pathname: '/bookings', params: { openBooking: bookingId } } as Href;
}

export function clientSplitHref(guestId: string): Href {
  return { pathname: '/clients', params: { openClient: guestId } } as Href;
}
