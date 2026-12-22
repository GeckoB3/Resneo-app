/** UX audit AS-4 and SE-4, the dated half and the business's side: the web's cases, word for word. */
import type { CalendarLike } from '@/lib/calendar/hours-mismatch';
import { businessOffer, businessOfferCopy } from '@/lib/calendar/hours-offer';
import {
  amendedRuns,
  datedBusinessOffer,
  datedCalendarOffers,
  extendOpeningHours,
  openingBlockWrites,
  weeklyBusinessOffer,
} from '@/lib/calendar/hours-offer-dated';
import type { VenueWideBlock } from '@/lib/calendar/venue-closures';
import type { OpeningHours } from '@/types/venue';

type HoursCalendar = CalendarLike;

const h = (start: number, end: number) => ({ start: start * 60, end: end * 60 });
const THU = '2026-12-24';

const open = (from: string, to: string) => ({ periods: [{ open: from, close: to }] });
const week = (thursday: unknown, rest: unknown = open('09:00', '17:00')) =>
  Object.fromEntries(['0', '1', '2', '3', '4', '5', '6'].map((k) => [k, k === '4' ? thursday : k === '0' ? { closed: true } : rest])) as OpeningHours;
const NINE_TO_FIVE = week(open('09:00', '17:00'));
const LATE_THURSDAY = week(open('09:00', '20:00'));

function calendar(id: string, name: string, thursday: { start: string; end: string }[], extra: Partial<HoursCalendar> = {}): HoursCalendar {
  const usual = [{ start: '09:00', end: '17:00' }];
  return {
    id,
    name,
    is_active: true,
    calendar_type: 'practitioner',
    working_hours: { '1': usual, '2': usual, '3': usual, '4': thursday, '5': usual, '6': usual },
    ...extra,
  } as HoursCalendar;
}
const block = (over: Partial<VenueWideBlock>): VenueWideBlock => ({
  id: 'b1',
  service_id: null,
  block_type: 'amended_hours',
  date_start: THU,
  date_end: THU,
  time_start: null,
  time_end: null,
  override_periods: [{ open: '09:00', close: '20:00' }],
  ...over,
});

describe('after a longer special day', () => {
  const input = { openingHours: NINE_TO_FIVE, blocksBefore: [], blocksAfter: [block({})], from: THU, to: THU };
  const hannah = calendar('h', 'Hannah', [{ start: '09:00', end: '17:00' }]);

  it('offers the date only, keeping the reason a calendar already had for its hours that day', () => {
    const withReason = { ...hannah, availability_exceptions: { [THU]: { periods: [{ start: '10:00', end: '17:00' }], reason: 'Late start' } } } as HoursCalendar;
    const [offer] = datedCalendarOffers({ ...input, calendars: [withReason] });
    expect(offer!.days).toEqual([{ key: THU, label: 'Thu 24 Dec', now: [h(10, 17)], next: [h(10, 20)] }]);
    expect(amendedRuns(withReason, offer!.days)).toEqual([
      { date_start: THU, date_end: THU, periods: [{ start: '10:00', end: '20:00' }], reason: 'Late start' },
    ]);
  });

  it('leaves out a calendar that has the day off', () => {
    const leave = [{ practitioner_id: 'h', start_date: '2026-12-23', end_date: '2026-12-26' }];
    expect(datedCalendarOffers({ ...input, calendars: [hannah], leave })).toEqual([]);
    const partDay = [{ ...leave[0]!, unavailable_start_time: '12:00', unavailable_end_time: '13:00' }];
    expect(datedCalendarOffers({ ...input, calendars: [hannah], leave: partDay })).toHaveLength(1);
  });

  it('groups dates in a row that get the same hours', () => {
    const range = { from: '2026-12-22', to: THU, blocksAfter: [block({ date_start: '2026-12-22' })] };
    const [offer] = datedCalendarOffers({ ...input, ...range, calendars: [hannah] });
    expect(amendedRuns(hannah, offer!.days)).toMatchObject([{ date_start: '2026-12-22', date_end: THU }]);
  });
});

describe('the other way round: a calendar past business hours', () => {
  const late = calendar('h', 'Hannah', [{ start: '09:00', end: '20:00' }]);
  const zoe = calendar('z', 'Zoe', [{ start: '12:00', end: '19:00' }]);

  it('offers longer business hours for that day and says who else they open up', () => {
    const offer = weeklyBusinessOffer({ calendarId: 'h', workingHours: late.working_hours!, openingHours: NINE_TO_FIVE, calendars: [late, zoe] })!;
    expect(offer).toMatchObject({ days: [{ key: '4', next: [h(9, 20)] }], alsoOpens: ['Zoe'] });
    const copy = businessOfferCopy(offer, 'Hannah');
    expect(copy.button).toBe('Also open the business until 20:00');
    expect(copy.also).toContain('Zoe');
    expect(extendOpeningHours(NINE_TO_FIVE, offer.days)).toEqual({ ...NINE_TO_FIVE, '4': open('09:00', '20:00') });
  });

  it('says the business is closed on a day it does not open', () => {
    const offer = businessOffer([{ key: '0', label: 'Sunday', calendar: [h(10, 14)], business: [] }])!;
    expect(businessOfferCopy(offer, 'Hannah').message).toContain('your business is closed then');
  });

  it('offers nothing when the hours already fit, or the business never set any', () => {
    const base = { calendarId: 'h', workingHours: late.working_hours!, calendars: [late] };
    expect(weeklyBusinessOffer({ ...base, openingHours: LATE_THURSDAY })).toBeNull();
    expect(weeklyBusinessOffer({ ...base, openingHours: null })).toBeNull();
  });

  it('opens a date with a special day of its own, or makes the one already there longer', () => {
    const dated = { calendarIds: ['h'], periods: [{ start: '09:00', end: '20:00' }], from: '2026-12-23', to: THU, openingHours: NINE_TO_FIVE, calendars: [late] };
    const own = block({ id: 'own', override_periods: [{ open: '10:00', close: '16:00' }] });
    const offer = datedBusinessOffer({ ...dated, blocks: [own] })!;
    expect(openingBlockWrites([own], offer.days)).toEqual([
      { date_start: '2026-12-23', date_end: '2026-12-23', override_periods: [{ open: '09:00', close: '20:00' }] },
      { id: 'own', date_start: THU, date_end: THU, override_periods: [{ open: '09:00', close: '20:00' }] },
    ]);
  });

  it('gives a date inside a longer special period a day of its own, never stretching the whole period', () => {
    const long = block({ id: 'long', date_start: '2026-12-20', date_end: '2026-12-31', override_periods: [{ open: '10:00', close: '16:00' }] });
    const writes = openingBlockWrites([long], [{ key: THU, label: '', now: [], next: [h(10, 20)] }]);
    expect(writes).toEqual([{ date_start: THU, date_end: THU, override_periods: [{ open: '10:00', close: '20:00' }] }]);
  });

  it('makes no offer over a closure, which longer hours could not open', () => {
    const closed = block({ block_type: 'closed', override_periods: null });
    expect(
      datedBusinessOffer({ calendarIds: ['h'], periods: [{ start: '09:00', end: '20:00' }], from: THU, to: THU, openingHours: NINE_TO_FIVE, calendars: [], blocks: [closed] }),
    ).toBeNull();
  });

  it('does not say another calendar would open on a date it leaves out', () => {
    const closed = block({ block_type: 'closed', override_periods: null });
    const offer = datedBusinessOffer({
      calendarIds: ['h'],
      periods: [{ start: '09:00', end: '20:00' }],
      from: '2026-12-23',
      to: THU,
      openingHours: NINE_TO_FIVE,
      // Works to 17:00 on the 23rd, which gains nothing, and to 20:00 on the 24th, which is closed.
      calendars: [calendar('t', 'Tom', [{ start: '09:00', end: '20:00' }])],
      blocks: [closed],
    })!;
    expect(offer.days.map((d) => d.key)).toEqual(['2026-12-23']);
    expect(offer.alsoOpens).toEqual([]);
  });
});
