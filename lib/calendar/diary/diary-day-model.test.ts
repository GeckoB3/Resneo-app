import type { CalendarGridBooking, CalendarGridResponse } from '@/types/calendar-grid';
import type { LinkedVenueCalendar } from '@/types/linked-venues';
import type { ScheduleBlockDTO } from '@/types/schedule-blocks';
import type { OpeningHours } from '@/types/venue';

import {
  bookingCountsByDate,
  buildMonthDayData,
  diaryDayFor,
  linkedBookingsOn,
  perCalendarCountsOn,
} from './diary-day-model';

function booking(id: string, status = 'Booked'): CalendarGridBooking {
  return { id, status, startTime: '10:00', endTime: '11:00' } as CalendarGridBooking;
}

function day(date: string, bookings: CalendarGridBooking[]) {
  return { date, workingHours: [], bookings, blocks: [], sessions: [] };
}

const GRID: CalendarGridResponse = {
  calendars: [
    {
      calendarId: 'cal-a',
      calendarName: 'Ann',
      dates: [
        day('2030-02-04', [booking('a1'), booking('a2', 'No-Show')]),
        day('2030-02-05', [booking('a3')]),
      ],
    },
    {
      calendarId: 'cal-b',
      calendarName: 'Bea',
      dates: [day('2030-02-04', [booking('b1'), booking('b2')])],
    },
    // A paused calendar the grid holds but the diary does not draw.
    { calendarId: 'cal-paused', calendarName: 'Pat', dates: [day('2030-02-04', [booking('p1')])] },
  ],
};

function linkedVenue(dates: (string | null)[]): LinkedVenueCalendar {
  return {
    venueId: 'v-partner',
    venueName: 'Partner',
    practitioners: [],
    bookings: dates.map((bookingDate, i) => ({ id: `l${i}`, bookingDate })),
  } as unknown as LinkedVenueCalendar;
}

function everyDay(d: OpeningHours['0']): OpeningHours {
  return { '0': d, '1': d, '2': d, '3': d, '4': d, '5': d, '6': d };
}

describe('diaryDayFor', () => {
  it('finds the viewed calendar on the anchor date', () => {
    expect(diaryDayFor(GRID, 'cal-a', '2030-02-05')?.bookings.map((b) => b.id)).toEqual(['a3']);
  });

  it('is null for an unknown calendar, a date the grid lacks, or no grid', () => {
    expect(diaryDayFor(GRID, 'nope', '2030-02-04')).toBeNull();
    expect(diaryDayFor(GRID, 'cal-b', '2030-02-05')).toBeNull();
    expect(diaryDayFor(undefined, 'cal-a', '2030-02-04')).toBeNull();
    expect(diaryDayFor(GRID, null, '2030-02-04')).toBeNull();
  });
});

describe('bookingCountsByDate', () => {
  it('adds every calendar per date and leaves No-Show out', () => {
    expect(bookingCountsByDate(GRID)).toEqual({ '2030-02-04': 4, '2030-02-05': 1 });
  });

  it('is empty without a grid', () => {
    expect(bookingCountsByDate(undefined)).toEqual({});
  });
});

describe('perCalendarCountsOn', () => {
  it('counts drawn calendars only, No-Show included, zero when the date is missing', () => {
    expect(perCalendarCountsOn(GRID, '2030-02-04', ['cal-a', 'cal-b'])).toEqual({ 'cal-a': 2, 'cal-b': 2 });
    expect(perCalendarCountsOn(GRID, '2030-02-05', ['cal-a', 'cal-b'])).toEqual({ 'cal-a': 1, 'cal-b': 0 });
  });
});

describe('linkedBookingsOn', () => {
  it('counts partner bookings on the anchor date across venues', () => {
    const venues = [linkedVenue(['2030-02-04', '2030-02-05']), linkedVenue(['2030-02-04'])];
    expect(linkedBookingsOn(venues, '2030-02-04')).toBe(2);
    expect(linkedBookingsOn([], '2030-02-04')).toBe(0);
  });
});

describe('buildMonthDayData', () => {
  const schedule = [
    { id: 's1', kind: 'class_session', date: '2030-02-04', class_instance_id: 'ci-1' },
    { id: 's2', kind: 'class_session', date: '2030-02-04', class_instance_id: 'ci-1' },
    { id: 's3', kind: 'event_ticket', date: '2030-02-05' },
    { id: 's4', kind: 'resource_booking', date: '2030-02-05' },
  ] as ScheduleBlockDTO[];

  const data = buildMonthDayData({
    grid: GRID,
    schedule,
    linkedVenues: [linkedVenue(['2030-02-04', '2030-02-04', null, '2030-03-01'])],
    openingHours: everyDay({ periods: [{ open: '09:00', close: '17:00' }] }),
    anchor: '2030-02-15',
    venueWideBlocks: [],
  });

  it('seeds every date of the displayed month', () => {
    const feb = Object.keys(data).filter((d) => d.startsWith('2030-02'));
    expect(feb).toHaveLength(28);
    expect(data['2030-02-01']).toEqual({
      appointments: 0,
      classes: 0,
      events: 0,
      resources: 0,
      linked: 0,
      status: 'open',
    });
  });

  it('counts appointments without No-Show, deduped classes, events, resources and partner bookings', () => {
    expect(data['2030-02-04']).toMatchObject({ appointments: 4, classes: 1, linked: 2 });
    expect(data['2030-02-05']).toMatchObject({ appointments: 1, events: 1, resources: 1, linked: 0 });
  });

  it('adds a date outside the month when a feed names one', () => {
    expect(data['2030-03-01']).toMatchObject({ linked: 1 });
  });

  it('reads a closed venue as closed', () => {
    const closed = buildMonthDayData({
      grid: undefined,
      schedule: undefined,
      linkedVenues: [],
      openingHours: everyDay({ closed: true }),
      anchor: '2030-02-15',
      venueWideBlocks: null,
    });
    expect(closed['2030-02-10']?.status).toBe('closed');
  });
});
