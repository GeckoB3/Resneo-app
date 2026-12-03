/**
 * What the offline diary keeps (AP-7): today and tomorrow, the fields a list needs, and nothing
 * about payments, cards or compliance.
 */
import { utf8Decode, utf8Encode } from '@/lib/offline-diary/cipher';
import { formatSavedAt, offlineDiaryBannerText, workingHoursLabel } from '@/lib/offline-diary/copy';
import {
  buildOfflineDays,
  isOfflineDiaryExpired,
  isOfflineDiarySnapshot,
  mergeOfflineDays,
  OFFLINE_DIARY_VERSION,
  offlineDaysToShow,
  offlineDiaryDates,
  type OfflineDiarySnapshot,
  workingHoursWithinBusiness,
} from '@/lib/offline-diary/snapshot';
import type { CalendarGridResponse } from '@/types/calendar-grid';

const grid: CalendarGridResponse = {
  calendars: [
    {
      calendarId: 'cal-1',
      calendarName: 'Jenny',
      dates: [
        {
          date: '2026-12-03',
          workingHours: [{ start: '09:00', end: '17:00' }],
          bookings: [
            {
              id: 'b2',
              guestName: 'Second',
              serviceName: 'Colour',
              startTime: '13:00',
              endTime: '14:00',
              status: 'Confirmed',
              payment_state: 'paid',
              card_state: 'protected',
              processing_time_blocks: [],
            },
            {
              id: 'b1',
              guestName: 'First',
              serviceName: 'Cut',
              startTime: '09:30',
              endTime: '10:00',
              status: 'Booked',
              client_arrived_at: '2026-12-03T09:25:00Z',
            },
            { id: 'bx', guestName: 'Gone', serviceName: 'Cut', startTime: '11:00', endTime: '', status: 'Cancelled' },
          ],
          blocks: [{ id: 'k1', startTime: '12:00', endTime: '13:00', reason: 'Lunch', type: 'break' }],
          sessions: [],
        },
        { date: '2026-12-05', workingHours: [], bookings: [], blocks: [], sessions: [] },
      ],
    },
  ],
};

describe('buildOfflineDays', () => {
  it('keeps the asked-for days, in time order, without cancelled bookings', () => {
    const days = buildOfflineDays(grid, ['2026-12-03', '2026-12-04']);
    expect(days.map((d) => d.date)).toEqual(['2026-12-03']);
    const cal = days[0].calendars[0];
    expect(cal.name).toBe('Jenny');
    expect(cal.bookings.map((b) => b.id)).toEqual(['b1', 'b2']);
    expect(cal.bookings[0].arrived).toBe(true);
    expect(cal.blocks).toEqual([{ startTime: '12:00', endTime: '13:00', reason: 'Lunch' }]);
  });

  it('keeps no payment, card or processing details', () => {
    const text = JSON.stringify(buildOfflineDays(grid, ['2026-12-03']));
    expect(text).not.toMatch(/payment|card_state|protected|paid|processing/);
  });

  it('adds a phone only where one is supplied', () => {
    const days = buildOfflineDays(grid, ['2026-12-03'], (id) => (id === 'b2' ? '07700 900123' : null));
    expect(days[0].calendars[0].bookings.map((b) => b.phone)).toEqual([null, '07700 900123']);
  });
});

describe('working hours within business hours (found on a phone, 3 Dec 2026)', () => {
  const open9to6 = { kind: 'open' as const, periods: [{ start: 9 * 60, end: 18 * 60 }] };

  it('saves the hours the live diary shows: the calendar working AND the business open', () => {
    const late = { ...grid, calendars: [{ ...grid.calendars[0], dates: [{ ...grid.calendars[0].dates[0], workingHours: [{ start: '09:00:00', end: '22:00:00' }] }] }] };
    const days = buildOfflineDays(late, ['2026-12-03'], undefined, () => open9to6);
    expect(days[0].calendars[0].workingHours).toEqual([{ start: '09:00', end: '18:00' }]);
    expect(workingHoursLabel(days[0].calendars[0].workingHours)).toBe('Working 09:00 to 18:00');
  });

  it('is not working on a day the business is closed, and unchanged when the hours are unknown', () => {
    const hours = [{ start: '09:00', end: '22:00' }];
    expect(workingHoursWithinBusiness(hours, { kind: 'closed' })).toEqual([]);
    expect(workingHoursWithinBusiness(hours, { kind: 'unknown' })).toEqual(hours);
    expect(workingHoursWithinBusiness(hours, null)).toEqual(hours);
  });

  it('keeps split hours that fall inside opening hours', () => {
    const split = { kind: 'open' as const, periods: [{ start: 10 * 60, end: 13 * 60 }, { start: 14 * 60, end: 17 * 60 }] };
    expect(workingHoursWithinBusiness([{ start: '09:00', end: '20:00' }], split)).toEqual([
      { start: '10:00', end: '13:00' },
      { start: '14:00', end: '17:00' },
    ]);
  });
});

describe('mergeOfflineDays and the days shown', () => {
  const day = (date: string, name: string) => ({
    date,
    calendars: [{ id: 'c', name, workingHours: [], bookings: [], blocks: [] }],
  });

  it('newer days win; days outside today and tomorrow are dropped', () => {
    const merged = mergeOfflineDays(
      [day('2026-12-02', 'old'), day('2026-12-03', 'old'), day('2026-12-04', 'old')],
      [day('2026-12-03', 'new'), day('2026-12-05', 'new')],
      '2026-12-03',
    );
    expect(merged.map((d) => `${d.date}:${d.calendars[0].name}`)).toEqual(['2026-12-03:new', '2026-12-04:old']);
  });

  it('shows only today and tomorrow, so a copy saved yesterday shows its second day as today', () => {
    const snapshot = { days: [day('2026-12-02', 'a'), day('2026-12-03', 'b')] } as unknown as OfflineDiarySnapshot;
    expect(offlineDaysToShow(snapshot, '2026-12-03').map((d) => d.date)).toEqual(['2026-12-03']);
    expect(offlineDiaryDates('2026-12-31')).toEqual(['2026-12-31', '2027-01-01']);
  });
});

describe('expiry and shape', () => {
  it('expires after 48 hours', () => {
    const now = new Date('2026-12-03T12:00:00Z');
    expect(isOfflineDiaryExpired({ savedAt: '2026-12-01T12:00:01Z' }, now)).toBe(false);
    expect(isOfflineDiaryExpired({ savedAt: '2026-12-01T11:59:59Z' }, now)).toBe(true);
    expect(isOfflineDiaryExpired({ savedAt: 'not a date' }, now)).toBe(true);
  });

  it('accepts only this version', () => {
    const ok = { v: OFFLINE_DIARY_VERSION, userId: 'u', siteKey: 'home', timeZone: 'Europe/London', savedAt: 'x', days: [] };
    expect(isOfflineDiarySnapshot(ok)).toBe(true);
    expect(isOfflineDiarySnapshot({ ...ok, v: 99 })).toBe(false);
    expect(isOfflineDiarySnapshot(null)).toBe(false);
  });
});

describe('copy', () => {
  it('says when the diary was saved: the time today, else the time and day', () => {
    const now = new Date('2026-12-03T15:00:00Z');
    expect(formatSavedAt('2026-12-03T14:05:00Z', 'Europe/London', now)).toBe('14:05');
    expect(formatSavedAt('2026-12-02T18:40:00Z', 'Europe/London', now)).toBe('18:40 on Wed 2 Dec');
  });

  it('is the banner line from the plan, with no em-dash', () => {
    const text = offlineDiaryBannerText('14:05');
    expect(text).toBe(
      "You're offline. Showing your diary as it was at 14:05. Changes are paused until you reconnect.",
    );
    expect(text).not.toContain('—');
    expect(workingHoursLabel([])).toBe('Not working');
    expect(workingHoursLabel([{ start: '09:00', end: '12:00' }, { start: '13:00', end: '17:00' }])).toBe(
      'Working 09:00 to 12:00 and 13:00 to 17:00',
    );
  });
});

describe('UTF-8 round trip (Hermes has no TextDecoder)', () => {
  it('decodes what it encodes, accents and emoji included', () => {
    const text = 'Zoë Ní Bhriain, café 👩🏽‍🦱 £45';
    expect(utf8Decode(utf8Encode(text))).toBe(text);
  });
});
