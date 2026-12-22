/**
 * Where a booking's day stands against the venue's today.
 *
 * Arrived and Start are things that happen on the day. Offered on a booking for next week, one slip
 * marked a client as here, or began the visit, days early (UX audit AD-9, VI-2). So:
 *
 *   before  neither is offered; Reschedule is the booking sheet's main button
 *   today   both, as they always were
 *   after   Arrived is over. Start stays on the booking sheet alone, because it is the way to
 *           Complete for a visit nobody marked on the day; the diary bars offer neither
 */
export type BookingDay = 'before' | 'today' | 'after';

/** `todayYmd` is the venue's day (`useVenueToday`), never the phone's. */
export function bookingDay(bookingDate: string | null | undefined, todayYmd: string): BookingDay {
  const day = bookingDate?.slice(0, 10);
  // A feed that carries no date is a day view of today's work: leave its actions alone.
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return 'today';
  if (day > todayYmd) return 'before';
  return day < todayYmd ? 'after' : 'today';
}
