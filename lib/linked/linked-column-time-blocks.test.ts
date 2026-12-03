/**
 * A collective partner's breaks and blocked time on its linked column (collective report,
 * 3 Dec 2026; web `buildLinkedCalendarBlocks`).
 */
import { isOccupyingBlock } from '@/lib/calendar/occupying-blocks';
import { linkedColumnTimeBlocks } from '@/lib/linked/linked-calendar-view';
import type { LinkedVenueCalendar } from '@/types/linked-venues';

// A Friday.
const DATE = '2026-12-04';
const WORKING = [{ start: '09:00', end: '17:00' }];

function venue(over: { schedule?: Record<string, unknown>; isActive?: boolean; manualBlocks?: LinkedVenueCalendar['manualBlocks'] } = {}) {
  return {
    practitioners: [
      {
        id: 'cal-sage',
        name: 'Sage',
        isActive: over.isActive ?? true,
        workingHours: {},
        schedule: (over.schedule ?? { break_times: [{ start: '13:00', end: '13:30' }] }) as never,
      },
    ],
    manualBlocks: over.manualBlocks,
  } as unknown as Pick<LinkedVenueCalendar, 'practitioners' | 'manualBlocks'>;
}

describe('linkedColumnTimeBlocks', () => {
  it("draws the partner's break on a day it works, read-only and a wall", () => {
    const [br] = linkedColumnTimeBlocks(venue(), 'cal-sage', DATE, WORKING);
    expect(br).toEqual(expect.objectContaining({ start: '13:00', end: '13:30', label: 'Break', isEditable: false, blockType: 'linked_break' }));
    expect(isOccupyingBlock(br!.blockType)).toBe(true);
  });

  it("uses the day's own breaks when the partner sets them by day", () => {
    const schedule = { break_times: [{ start: '13:00', end: '13:30' }], break_times_by_day: { '5': [{ start: '12:00', end: '12:45' }] } };
    expect(linkedColumnTimeBlocks(venue({ schedule }), 'cal-sage', DATE, WORKING).map((b) => b.start)).toEqual(['12:00']);
  });

  it('draws no break on a day off, for an archived calendar, or on a venue-level column', () => {
    expect(linkedColumnTimeBlocks(venue(), 'cal-sage', DATE, [])).toEqual([]);
    expect(linkedColumnTimeBlocks(venue({ isActive: false }), 'cal-sage', DATE, WORKING)).toEqual([]);
    expect(linkedColumnTimeBlocks(venue(), null, DATE, WORKING)).toEqual([]);
  });

  it("draws the partner's blocked time as Blocked, only on its calendar and date", () => {
    const manualBlocks = [
      { id: 'b1', calendarId: 'cal-sage', date: DATE, start: '11:00', end: '12:30' },
      { id: 'b2', calendarId: 'cal-other', date: DATE, start: '10:00', end: '11:00' },
      { id: 'b3', calendarId: 'cal-sage', date: '2026-12-05', start: '10:00', end: '11:00' },
    ];
    const blocks = linkedColumnTimeBlocks(venue({ schedule: {}, manualBlocks }), 'cal-sage', DATE, WORKING);
    expect(blocks).toEqual([
      { id: 'linked-block-b1', start: '11:00', end: '12:30', label: 'Blocked', isEditable: false, blockType: 'linked_manual' },
    ]);
    expect(isOccupyingBlock(blocks[0]!.blockType)).toBe(true);
  });

  it('an older feed with no blocks draws nothing new', () => {
    expect(linkedColumnTimeBlocks(venue({ schedule: {} }), 'cal-sage', DATE, WORKING)).toEqual([]);
  });
});
