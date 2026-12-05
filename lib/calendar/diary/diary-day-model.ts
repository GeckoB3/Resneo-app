/**
 * What the diary reads off its feeds for a day or a month (codebase health plan 5.5.2): the viewed
 * calendar's day, the booking counts behind the week strip, the month grid and the switcher chips,
 * and the month grid's per-date datum. Pure; moved verbatim from the useMemo bodies of
 * `app/(app)/(tabs)/index.tsx`, which still owns the memoisation.
 */
import type { MonthDayDatum } from '@/components/calendar/MonthGrid';
import { dedupeScheduleDTOs } from '@/lib/calendar/schedule-block-view';
import { venueDayHours, type VenueWideBlock } from '@/lib/calendar/venue-closures';
import { addDaysToDateStr, getMonthRangeFromDate } from '@/lib/dates/venue-dates';
import type { CalendarGridDay, CalendarGridResponse } from '@/types/calendar-grid';
import type { LinkedVenueCalendar } from '@/types/linked-venues';
import type { ScheduleBlockDTO } from '@/types/schedule-blocks';
import type { OpeningHours } from '@/types/venue';

/** The viewed calendar's day on the anchor date, or null when the grid does not hold it. */
export function diaryDayFor(
  grid: CalendarGridResponse | undefined,
  effectiveId: string | null,
  anchor: string,
): CalendarGridDay | null {
  const calendar = grid?.calendars.find((c) => c.calendarId === effectiveId);
  return calendar?.dates.find((d) => d.date === anchor) ?? null;
}

/**
 * date → total bookings across all calendars (for week strip + month grid).
 * Excludes No-Show so the per-day badge matches the web's
 * buildMonthDayScheduleCounts (which drops Cancelled + No-Show). Cancelled is
 * already absent from the calendar-grid payload, so No-Show is the only filter
 * needed here.
 */
export function bookingCountsByDate(grid: CalendarGridResponse | undefined): Record<string, number> {
  const map: Record<string, number> = {};
  for (const calendar of grid?.calendars ?? []) {
    for (const d of calendar.dates) {
      const visible = d.bookings.filter((b) => b.status !== 'No-Show').length;
      map[d.date] = (map[d.date] ?? 0) + visible;
    }
  }
  return map;
}

export interface MonthDayDataInput {
  grid: CalendarGridResponse | undefined;
  /** The venue schedule feed (classes, events, resources). */
  schedule: ScheduleBlockDTO[] | undefined;
  linkedVenues: LinkedVenueCalendar[];
  openingHours: OpeningHours | null | undefined;
  /** Any date of the displayed month ("YYYY-MM-DD"). */
  anchor: string;
  venueWideBlocks: VenueWideBlock[] | null | undefined;
}

/**
 * date → rich month-grid datum (per-type counts + linked count + open/closed
 * status) for the displayed month. Appointments come from the grid (No-Show
 * excluded), classes/events/resources from the deduped schedule feed, linked
 * from the linked-calendar feed, and the open/closed status from the venue's
 * weekly hours. Drives the MonthGrid dots / heatmap / Open-Closed label / "+N".
 */
export function buildMonthDayData({
  grid,
  schedule,
  linkedVenues,
  openingHours,
  anchor,
  venueWideBlocks,
}: MonthDayDataInput): Record<string, MonthDayDatum> {
  const map: Record<string, MonthDayDatum> = {};
  const ensure = (date: string): MonthDayDatum => {
    let d = map[date];
    if (!d) {
      const hours = venueDayHours(openingHours, date, venueWideBlocks).kind;
      d = {
        appointments: 0,
        classes: 0,
        events: 0,
        resources: 0,
        linked: 0,
        status: hours === 'closed' ? 'closed' : hours === 'open' ? 'open' : 'unknown',
      };
      map[date] = d;
    }
    return d;
  };

  // Seed EVERY in-month date so empty days still carry their Open/Closed status
  // (the label only shows on empty in-month days). The grid fetches the full
  // month range in month scope, so this covers exactly the displayed month.
  {
    const monthRange = getMonthRangeFromDate(anchor);
    let cursor = monthRange.from;
    // Guard against an unbounded loop on malformed bounds (max 31 days).
    for (let i = 0; i < 31 && cursor <= monthRange.to; i += 1) {
      ensure(cursor);
      cursor = addDaysToDateStr(cursor, 1);
    }
  }

  // Appointments (calendar-grid), No-Show excluded.
  for (const calendar of grid?.calendars ?? []) {
    for (const day of calendar.dates) {
      const n = day.bookings.filter((b) => b.status !== 'No-Show').length;
      if (n > 0) ensure(day.date).appointments += n;
    }
  }

  // Classes / events / resources (schedule feed) — dedupe class instances so a
  // busy class counts once (mirrors the grid overlay dedupe).
  for (const dto of dedupeScheduleDTOs(schedule ?? [])) {
    const d = ensure(dto.date);
    if (dto.kind === 'class_session') d.classes += 1;
    else if (dto.kind === 'event_ticket') d.events += 1;
    else if (dto.kind === 'resource_booking') d.resources += 1;
  }

  // Linked-venue bookings per date → the "+N" chip. Counted across all linked
  // venues for the date (month scope is own-venue for the grids, but the count
  // hint is cheap and useful here).
  for (const v of linkedVenues) {
    for (const b of v.bookings) {
      if (b.bookingDate) ensure(b.bookingDate).linked += 1;
    }
  }

  return map;
}

/**
 * practitionerId → bookings on the anchor date (badges on the switcher chips).
 * Drawn calendars only: the grid also holds paused calendars with nothing
 * live on the day, which have no chip and no column to count for.
 */
export function perCalendarCountsOn(
  grid: CalendarGridResponse | undefined,
  anchor: string,
  calendarIds: string[],
): Record<string, number> {
  const map: Record<string, number> = {};
  const drawn = new Set(calendarIds);
  for (const calendar of grid?.calendars ?? []) {
    if (!drawn.has(calendar.calendarId)) continue;
    const dateData = calendar.dates.find((d) => d.date === anchor);
    map[calendar.calendarId] = dateData?.bookings.length ?? 0;
  }
  return map;
}

/** Linked-venue bookings on the anchor date, across every linked venue. */
export function linkedBookingsOn(linkedVenues: LinkedVenueCalendar[], anchor: string): number {
  let n = 0;
  for (const v of linkedVenues) {
    for (const b of v.bookings) if (b.bookingDate === anchor) n += 1;
  }
  return n;
}
