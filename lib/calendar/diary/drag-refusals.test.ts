import type { CalendarGridBooking } from '@/types/calendar-grid';

import {
  landsOnAnotherBooking,
  othersColumnRefusal,
  pausedColumnRefusal,
  visitSiblingOverlap,
  type DiaryDayRow,
} from './drag-refusals';

function row(
  id: string,
  calendarId: string | null,
  startTime: string,
  endTime: string,
  extra: Partial<CalendarGridBooking> = {},
  calendarName: string | null = calendarId === 'cal-b' ? 'Steph' : 'Ann',
): DiaryDayRow {
  return {
    booking: {
      id,
      status: 'Booked',
      startTime,
      endTime,
      serviceName: `Service ${id}`,
      group_booking_id: null,
      person_label: null,
      ...extra,
    } as CalendarGridBooking,
    calendarId,
    calendarName,
  };
}

const VISIT = { group_booking_id: 'g1' };
const ROWS: DiaryDayRow[] = [
  row('moved', 'cal-a', '10:00', '11:00', VISIT),
  row('sib-same', 'cal-a', '11:00', '11:30', VISIT),
  row('sib-other', 'cal-b', '10:45', '11:15', VISIT),
  row('other-client', 'cal-a', '13:00', '14:00'),
  row('cancelled', 'cal-a', '15:00', '16:00', { status: 'Cancelled' }),
  row('no-end', 'cal-a', '16:00', ''),
  row('party-member', 'cal-a', '17:00', '18:00', { group_booking_id: 'g1', person_label: 'Guest 2' }),
];

const at = (h: number, m = 0) => h * 60 + m;

describe('landsOnAnotherBooking', () => {
  const base = { bookingId: 'moved', groupBookingId: 'g1', calendarId: 'cal-a' };
  it.each([
    ['another client in the window', at(13, 30), at(14, 30), 'cal-a', true],
    ['touching the end of another booking only', at(14), at(15), 'cal-a', false],
    ['the visit’s own service', at(11), at(11, 30), 'cal-a', false],
    ['the moved booking itself', at(10), at(11), 'cal-a', false],
    ['a cancelled booking', at(15), at(16), 'cal-a', false],
    ['a row with no end, inside its default 30 minutes', at(16, 15), at(16, 45), 'cal-a', true],
    ['a row with no end, past its default 30 minutes', at(16, 30), at(16, 45), 'cal-a', false],
    ['a person of a party is another client', at(17, 15), at(17, 45), 'cal-a', true],
    ['the same window on another column', at(13, 30), at(14, 30), 'cal-b', false],
  ])('%s', (_label, startMin, endMin, calendarId, expected) => {
    expect(landsOnAnotherBooking(ROWS, { ...base, startMin, endMin, calendarId })).toBe(expected);
  });
});

describe('visitSiblingOverlap', () => {
  const base = { bookingId: 'moved', groupBookingId: 'g1' };
  it.each([
    ['clear of every sibling', at(8), at(9), 'cal-a', { twoPlaces: null, sameColumn: 0, otherColumns: 0 }],
    ['over its sibling on the same column', at(11, 15), at(11, 30), 'cal-a', { twoPlaces: null, sameColumn: 1, otherColumns: 0 }],
    ['over both siblings', at(10, 30), at(11, 15), 'cal-a', { sameColumn: 1, otherColumns: 1 }],
  ])('%s', (_label, startMin, endMin, calendarId, expected) => {
    expect(visitSiblingOverlap(ROWS, { ...base, startMin, endMin, calendarId })).toMatchObject(expected);
  });

  it('names the sibling with someone else, its person and time', () => {
    const out = visitSiblingOverlap(ROWS, { ...base, startMin: at(10, 50), endMin: at(11), calendarId: 'cal-a' });
    expect(out.otherColumns).toBe(1);
    expect(out.twoPlaces).toContain('Service sib-other');
    expect(out.twoPlaces).toContain('Steph');
    expect(out.twoPlaces).toContain('10:45');
  });
});

describe('pausedColumnRefusal', () => {
  const paused = new Map([['cal-p', 'Pat']]);
  it.each([
    ['a paused column', 'cal-p', true],
    ['an active column', 'cal-a', false],
    ['no column', null, false],
    ['undefined', undefined, false],
  ])('%s', (_label, calendarId, refused) => {
    const out = pausedColumnRefusal(paused, calendarId);
    if (refused) expect(out).toContain('Pat');
    else expect(out).toBeNull();
  });
});

describe('othersColumnRefusal', () => {
  type Scope = Parameters<typeof othersColumnRefusal>[0];
  const restricted: Scope = { restricted: true, allows: (target) => target === 'mine' };
  const open: Scope = { restricted: false, allows: () => true };
  const resources = [{ display_on_calendar_id: 'hosts-room' }];
  it.each([
    ['open scope', open, 'theirs', null],
    ['own column', restricted, 'mine', null],
    ['someone else’s column hosting a resource', restricted, 'hosts-room', null],
    ['someone else’s column', restricted, 'theirs', 'refuse'],
    ['no column at all', restricted, null, 'refuse'],
  ])('%s', (_label, diary, calendarId, expected) => {
    const out = othersColumnRefusal(diary, calendarId, resources);
    if (expected) expect(typeof out).toBe('string');
    else expect(out).toBeNull();
  });
});
