import {
  BOOKINGS_RANGE_PAGE_ROWS,
  bookingsRangeMoreNote,
  canLoadMoreBookingsInRange,
  nextBookingsRangeLimit,
} from './bookings-range-page';

/** PERF-2: a long range loads 500 bookings at a time, and says so (web parity). */
describe('bookings range paging', () => {
  it('asks for 500 more each time, never past the route ceiling', () => {
    expect(BOOKINGS_RANGE_PAGE_ROWS).toBe(500);
    expect(nextBookingsRangeLimit(500)).toBe(1000);
    expect(nextBookingsRangeLimit(9800)).toBe(10_000);
    expect(canLoadMoreBookingsInRange(9500)).toBe(true);
    expect(canLoadMoreBookingsInRange(10_000)).toBe(false);
  });

  it('says the range is large in the same words as web, with no em-dash', () => {
    expect(bookingsRangeMoreNote(500)).toBe(
      'This range has more than 500 bookings, so they load 500 at a time. You are seeing the earliest 500.',
    );
    expect(bookingsRangeMoreNote(10_000)).toContain('Choose a shorter range to see the rest.');
    expect(bookingsRangeMoreNote(1500)).not.toMatch(/—/);
  });
});
