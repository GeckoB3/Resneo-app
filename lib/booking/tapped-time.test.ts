import { plainWarning, tappedTimeVerdict, verdictWords, withoutOverrideHint, type DayTimes } from '@/lib/booking/tapped-time';
import type { AppointmentSlot } from '@/types/appointment-availability';

const slot = (time: string) => ({ start_time: `${time}:00`, practitioner_id: 'p' }) as AppointmentSlot;
const day = (over: Partial<DayTimes> = {}): DayTimes => ({
  slots: [slot('10:15'), slot('12:00')],
  visibleSlots: [slot('10:15'), slot('12:00')],
  isToday: false,
  nowMinutes: 9 * 60,
  noticeHours: 1,
  allowSameDay: true,
  unavailableReason: null,
  ...over,
});

describe('tappedTimeVerdict', () => {
  it('finds the free slot', () => {
    expect(tappedTimeVerdict('10:15', day())).toMatchObject({ kind: 'free', slot: { start_time: '10:15:00' } });
  });

  it('tells past, notice, same day and a taken time apart', () => {
    const today = { isToday: true, visibleSlots: [slot('12:00')] };
    expect(tappedTimeVerdict('08:45', day(today))).toEqual({ kind: 'past' });
    expect(tappedTimeVerdict('10:15', day({ ...today, noticeHours: 2 }))).toEqual({ kind: 'notice', hours: 2 });
    expect(tappedTimeVerdict('10:15', day({ ...today, visibleSlots: [], allowSameDay: false }))).toEqual({ kind: 'same_day' });
    // Offered to nobody at that time: something is in the way, whatever the day.
    expect(tappedTimeVerdict('10:30', day(today))).toEqual({ kind: 'taken' });
    expect(tappedTimeVerdict('10:30', day())).toEqual({ kind: 'taken' });
  });

  it('gives the server’s reason when a rule rules the date out, without pointing at another page', () => {
    const reason =
      'This service opens for booking 60 days ahead. To book it anyway, tick "Override availability" on the first step of New booking.';
    expect(tappedTimeVerdict('10:15', day({ slots: [], visibleSlots: [], unavailableReason: reason }))).toEqual({
      kind: 'rule',
      reason: 'This service opens for booking 60 days ahead.',
    });
    expect(withoutOverrideHint('Closed that day.')).toBe('Closed that day.');
  });
});

it('puts it in words staff would use', () => {
  const who = { time: '10:15', person: 'Ella', service: 'Colour' };
  expect(verdictWords({ kind: 'notice', hours: 1 }, who)).toEqual({
    title: '10:15 is too soon',
    reason: 'Colour needs 1 hour’s notice.',
  });
  expect(verdictWords({ kind: 'taken' }, who).title).toBe('10:15 is not free with Ella');
  expect(verdictWords({ kind: 'taken' }, { ...who, person: null }).title).toBe('Nobody is free at 10:15');
  expect(plainWarning('Outside working hours', 'Ella', 'Colour')).toBe('It is outside Ella’s working hours.');
  // Anything new from the server is shown as it came.
  expect(plainWarning('Ella does not usually offer Colour', 'Ella', 'Colour')).toBe('Ella does not usually offer Colour.');
});
