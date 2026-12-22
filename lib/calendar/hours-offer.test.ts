/** UX audit AS-4: what is offered after business hours get longer, and what is left alone (web parity). */
import { calendarOfferCopy, extendCalendarDay, openCalendarsLabel } from '@/lib/calendar/hours-offer';
import { extendWorkingHours, weeklyCalendarOffers } from '@/lib/calendar/hours-offer-stored';
import type { CalendarLike } from '@/lib/calendar/hours-mismatch';
import type { OpeningHours } from '@/types/venue';

const TODAY = '2026-12-21'; // a Monday
const h = (start: number, end: number) => ({ start: start * 60, end: end * 60 });
const day = (calendar: ReturnType<typeof h>[], before: ReturnType<typeof h>[] | null, after: ReturnType<typeof h>[] | null) =>
  extendCalendarDay({ key: '4', label: 'Thursday', calendar, businessBefore: before, businessAfter: after });

const open = (from: string, to: string) => ({ periods: [{ open: from, close: to }] });
const week = (thursday: unknown) =>
  Object.fromEntries(['0', '1', '2', '3', '4', '5', '6'].map((k) => [k, k === '4' ? thursday : k === '0' ? { closed: true } : open('09:00', '17:00')])) as OpeningHours;
const NINE_TO_FIVE = week(open('09:00', '17:00'));
const LATE_THURSDAY = week(open('09:00', '20:00'));
const usual = [{ start: '09:00', end: '17:00' }];

function calendar(id: string, name: string, thursday: { start: string; end: string }[], extra: Partial<CalendarLike> = {}): CalendarLike {
  return { id, name, is_active: true, working_hours: { '1': usual, '2': usual, '3': usual, '4': thursday, '5': usual, '6': usual }, ...extra };
}
const hannah = calendar('h', 'Hannah', usual);

describe('one calendar on one day', () => {
  it('extends to the new closing time, keeping its gaps', () => {
    expect(day([h(9, 12), h(13, 17)], [h(9, 17)], [h(9, 20)])).toMatchObject({ next: [h(9, 12), h(13, 20)], followedBusiness: true });
  });

  it('marks a calendar that already finished before the business as a choice', () => {
    expect(day([h(9, 15)], [h(9, 17)], [h(9, 20)])).toMatchObject({ followedBusiness: false });
  });

  it.each([
    ['shorter business hours', day([h(9, 17)], [h(9, 17)], [h(9, 16)])],
    ['a calendar that already works late', day([h(9, 20)], [h(9, 17)], [h(9, 20)])],
    ['a day off while the business was open', day([], [h(9, 17)], [h(9, 20)])],
    ['business hours that were never set', day([h(9, 17)], null, [h(9, 20)])],
  ])('offers nothing for %s', (_name, offer) => expect(offer).toBeNull());
});

describe('after longer weekly hours', () => {
  it('says it is your calendar when there is only one', () => {
    const offers = weeklyCalendarOffers([hannah], NINE_TO_FIVE, LATE_THURSDAY, TODAY);
    expect(calendarOfferCopy(offers, 1)!.message).toBe(
      'Your calendar is still open 09:00 to 17:00 on Thursday, so clients cannot book your longer hours.',
    );
    expect(openCalendarsLabel(offers, 1)).toBe('Also open my calendar until 20:00');
  });

  it('leaves out rooms, paused calendars and a recurring day off', () => {
    const left = [
      calendar('r', 'Room', usual, { calendar_type: 'resource' }),
      calendar('i', 'Old', usual, { is_active: false }),
      calendar('d', 'Dee', usual, { days_off: ['thu'] }),
    ];
    expect(weeklyCalendarOffers(left, NINE_TO_FIVE, LATE_THURSDAY, TODAY)).toEqual([]);
  });

  it('reads the older stored shapes: sun to sat keys, and one open and close a day', () => {
    const legacy = calendar('l', 'Lee', []);
    legacy.working_hours = { thu: usual };
    const before = week({ open: '09:00', close: '17:00' });
    const [offer] = weeklyCalendarOffers([legacy], before, LATE_THURSDAY, TODAY);
    expect(offer!.days).toEqual([{ key: '4', label: 'Thursday', now: [h(9, 17)], next: [h(9, 20)] }]);
    expect(extendWorkingHours(legacy.working_hours, offer!.days)).toEqual({ '4': [{ start: '09:00', end: '20:00' }] });
  });

  it('sends a calendar with hours planned ahead to that plan instead', () => {
    const plan = (from: string) =>
      calendar('h', 'Hannah', usual, {
        schedule_periods: { version: 1, periods: [{ id: 'p', from, until: null, cycle_start: from, weeks: [hannah.working_hours] }] },
      });
    expect(weeklyCalendarOffers([plan('2026-12-14')], NINE_TO_FIVE, LATE_THURSDAY, TODAY)[0]).toMatchObject({ plannedAhead: true });
    expect(weeklyCalendarOffers([plan('2027-01-11')], NINE_TO_FIVE, LATE_THURSDAY, TODAY)[0]!.plannedAhead).toBeUndefined();
  });

  it('writes only the offered day, whatever the others hold now', () => {
    const [offer] = weeklyCalendarOffers([hannah], NINE_TO_FIVE, LATE_THURSDAY, TODAY);
    const stored = { '4': [{ start: '08:00', end: '17:00' }], '5': [{ start: '10:00', end: '11:00' }] };
    expect(extendWorkingHours(stored, offer!.days)).toEqual({ '4': [{ start: '08:00', end: '20:00' }], '5': stored['5'] });
  });
});
