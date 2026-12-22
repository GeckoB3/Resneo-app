import { bookingDay } from '@/lib/booking/booking-day';
import { calendarDateInTimeZone } from '@/lib/dates/venue-dates';

describe('bookingDay (AD-9, VI-2)', () => {
  it('places a booking before, on or after the venue’s day', () => {
    expect(bookingDay('2026-12-22', '2026-12-21')).toBe('before');
    expect(bookingDay('2026-12-21', '2026-12-21')).toBe('today');
    expect(bookingDay('2026-12-20', '2026-12-21')).toBe('after');
    expect(bookingDay('2027-01-01', '2026-12-31')).toBe('before');
  });

  it('goes by the venue’s clock, not the phone’s', () => {
    // 23:30 UTC on the 21st is already the 22nd in Paris.
    const now = new Date('2026-12-21T23:30:00Z');
    expect(bookingDay('2026-12-22', calendarDateInTimeZone(now, 'Europe/Paris'))).toBe('today');
    expect(bookingDay('2026-12-22', calendarDateInTimeZone(now, 'Europe/London'))).toBe('before');
  });

  it('leaves a row with no date as it is', () => {
    expect(bookingDay(null, '2026-12-21')).toBe('today');
  });
});
