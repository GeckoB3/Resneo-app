import { isUpcomingCustomerBooking, splitUpcomingPast } from '@/lib/customer/booking-when';

const now = new Date('2026-06-15T13:00:00Z'); // 14:00 in London (summer time)

describe('upcoming or past, on the real clock', () => {
  it('a booking that finished this morning is past, one later today is upcoming', () => {
    expect(isUpcomingCustomerBooking({ booking_date: '2026-06-15', ends_at: '2026-06-15T10:00:00+01:00' }, now)).toBe(false);
    expect(isUpcomingCustomerBooking({ booking_date: '2026-06-15', starts_at: '2026-06-15T16:00:00+01:00', ends_at: '2026-06-15T17:00:00+01:00' }, now)).toBe(true);
  });

  it("yesterday is past just after midnight in summer time, not until 1am (the UTC date's mistake)", () => {
    const justAfterMidnight = new Date('2026-06-15T23:30:00Z'); // 00:30 on the 16th in London
    expect(isUpcomingCustomerBooking({ booking_date: '2026-06-15', time_zone: 'Europe/London' }, justAfterMidnight)).toBe(false);
  });

  it('keeps a visit whole while any of its services is still to come', () => {
    const rows = [
      { booking_date: '2026-06-15', ends_at: '2026-06-15T13:15:00+01:00', visit_key: 'v1' },
      { booking_date: '2026-06-15', ends_at: '2026-06-15T15:30:00+01:00', visit_key: 'v1' },
    ];
    const { upcoming, past } = splitUpcomingPast(rows, now);
    expect(upcoming).toHaveLength(2);
    expect(past).toHaveLength(0);
  });
});
