/**
 * Paging for the Bookings tab's Week, Month and Custom ranges (PERF-2, as web's
 * `src/lib/booking/bookings-range-page.ts`). A range is asked for 500 bookings at a time
 * (`limit` on GET /api/venue/bookings/list, earliest first), and "Load more bookings" asks for 500
 * more, up to the route's ceiling of 10,000. A reply with `truncated: true` means there are more.
 * An older server ignores `limit` and sends the whole range, which is today's behaviour.
 */
export const BOOKINGS_RANGE_PAGE_ROWS = 500;
/** The route's own ceiling. */
export const BOOKINGS_RANGE_LIMIT_CEILING = 10_000;

/** The `limit` to ask for after "Load more bookings". */
export function nextBookingsRangeLimit(current: number): number {
  return Math.min(current + BOOKINGS_RANGE_PAGE_ROWS, BOOKINGS_RANGE_LIMIT_CEILING);
}

/** Whether "Load more bookings" can bring more rows, given how many the last reply was allowed. */
export function canLoadMoreBookingsInRange(shownLimit: number): boolean {
  return shownLimit < BOOKINGS_RANGE_LIMIT_CEILING;
}

/** What the list says when a range holds more bookings than are shown. */
export function bookingsRangeMoreNote(shownLimit: number): string {
  const n = shownLimit.toLocaleString('en-GB');
  return canLoadMoreBookingsInRange(shownLimit)
    ? `This range has more than ${n} bookings, so they load ${BOOKINGS_RANGE_PAGE_ROWS} at a time. You are seeing the earliest ${n}.`
    : `This range has more than ${n} bookings. You are seeing the earliest ${n}. Choose a shorter range to see the rest.`;
}
