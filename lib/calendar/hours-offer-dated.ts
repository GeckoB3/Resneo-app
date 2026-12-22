/**
 * The rest of the web's `src/lib/calendar/hours-offer-stored.ts` (UX audit AS-4 and SE-4): hours on
 * particular dates, and the other way round, where a calendar was made longer than the business.
 * Change both together. Pure: `lib/queries/useOpenBusinessForLonger.ts` and
 * `useOpenCalendarsForLonger.ts` hold the requests.
 */
import {
  AMENDED_HOURS_MAX_DATES,
  enumerateDatesInclusive,
  type HoursPeriod,
} from '@/lib/availability/calendar-amended-hours';
import { calendarDateOverride, calendarHours } from '@/lib/calendar/calendar-hours';
import type { CalendarLike } from '@/lib/calendar/hours-mismatch';
import { closureWindowsForDate, venueDayHours, type VenueWideBlock } from '@/lib/calendar/venue-closures';
import type { OpeningHours } from '@/types/venue';

import {
  businessOffer,
  calendarOffers,
  clock,
  joinSpans,
  type BusinessOffer,
  type BusinessSpans,
  type CalendarOffer,
  type DayExtension,
  type MinuteSpan,
} from './hours-offer';
import {
  addDays,
  businessWeekday,
  DAY_NAMES,
  offerCalendars,
  spansOf,
  WEEK,
  weekdaySpans,
  type WeeklyHours,
} from './hours-offer-stored';

function businessDate(hours: OpeningHours | null | undefined, blocks: readonly VenueWideBlock[], date: string): BusinessSpans {
  const day = venueDayHours(hours, date, [...blocks]);
  if (day.kind === 'unknown') return null;
  return day.kind === 'closed' ? [] : day.periods;
}

/** "Thu 24 Dec". */
export function dateLabel(ymd: string): string {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export interface FullDayLeave {
  practitioner_id: string;
  start_date: string;
  end_date: string;
  unavailable_start_time?: string | null;
  unavailable_end_time?: string | null;
}

/** After a special day was saved: the calendars that still finish earlier or start later on it. */
export function datedCalendarOffers(input: {
  calendars: readonly CalendarLike[];
  openingHours: OpeningHours | null | undefined;
  blocksBefore: readonly VenueWideBlock[];
  blocksAfter: readonly VenueWideBlock[];
  from: string;
  to: string;
  leave?: readonly FullDayLeave[];
}): CalendarOffer[] {
  const dates = enumerateDatesInclusive(input.from, input.to);
  if (dates.length > AMENDED_HOURS_MAX_DATES) return [];
  const away = (id: string, date: string) =>
    (input.leave ?? []).some(
      (l) =>
        l.practitioner_id === id &&
        !l.unavailable_start_time &&
        !l.unavailable_end_time &&
        l.start_date <= date &&
        date <= l.end_date,
    );
  const business = dates.map((date) => ({
    date,
    businessBefore: businessDate(input.openingHours, input.blocksBefore, date),
    businessAfter: businessDate(input.openingHours, input.blocksAfter, date),
  }));
  return calendarOffers(
    offerCalendars(input.calendars).map((calendar) => ({
      id: calendar.id,
      name: calendar.name,
      days: business
        .filter(({ date }) => !away(calendar.id, date))
        .map(({ date, ...sides }) => ({
          key: date,
          label: dateLabel(date),
          calendar: calendarHours(calendar, date),
          ...sides,
        })),
    })),
  );
}

/** After a calendar's weekly hours were saved: longer business hours that would let clients book them. */
export function weeklyBusinessOffer(input: {
  calendarId: string;
  workingHours: WeeklyHours;
  openingHours: OpeningHours | null | undefined;
  calendars: readonly CalendarLike[];
}): BusinessOffer | null {
  const others = offerCalendars(input.calendars).filter((c) => c.id !== input.calendarId);
  return businessOffer(
    WEEK.map((dow) => ({
      key: String(dow),
      label: DAY_NAMES[dow]!,
      calendar: weekdaySpans(input.workingHours, dow),
      business: businessWeekday(input.openingHours, dow),
      others: others.map((c) => ({ name: c.name, spans: weekdaySpans(c.working_hours as WeeklyHours | null | undefined, dow) })),
    })),
  );
}

/**
 * After a calendar was given different hours on some dates: longer business hours for those dates.
 * A date the business is closed on by a closure is left out: a closure always wins over hours, so
 * only removing it would open the day.
 */
export function datedBusinessOffer(input: {
  calendarIds: readonly string[];
  periods: readonly HoursPeriod[];
  from: string;
  to: string;
  openingHours: OpeningHours | null | undefined;
  blocks: readonly VenueWideBlock[];
  calendars: readonly CalendarLike[];
}): BusinessOffer | null {
  const dates = enumerateDatesInclusive(input.from, input.to);
  if (dates.length > AMENDED_HOURS_MAX_DATES) return null;
  const calendar = spansOf(input.periods);
  const others = offerCalendars(input.calendars).filter((c) => !input.calendarIds.includes(c.id));
  const closureInTheWay = (date: string) =>
    closureWindowsForDate(input.blocks, date).some((c) => calendar.some((s) => s.start < c.end && c.start < s.end));
  return businessOffer(
    dates
      .filter((date) => !closureInTheWay(date))
      .map((date) => ({
        key: date,
        label: dateLabel(date),
        calendar,
        business: businessDate(input.openingHours, input.blocks, date),
        others: others.map((c) => ({ name: c.name, spans: calendarHours(c, date) })),
      })),
  );
}

// ── Back to what the save routes take ────────────────────────────────────────

const asStartEnd = (spans: readonly MinuteSpan[]) => spans.map((s) => ({ start: clock(s.start), end: clock(s.end) }));
const asOpenClose = (spans: readonly MinuteSpan[]) => spans.map((s) => ({ open: clock(s.start), close: clock(s.end) }));

/** The business's week with the offered days made longer; every other day as it is stored now. */
export function extendOpeningHours(stored: OpeningHours | null | undefined, days: readonly DayExtension[]): OpeningHours {
  const next: Record<string, unknown> = { ...(stored ?? {}) };
  for (const day of days) {
    next[day.key] = {
      periods: asOpenClose(joinSpans([...(businessWeekday(stored, Number(day.key)) ?? []), ...day.next])),
    };
  }
  return next as OpeningHours;
}

export interface AmendedRun {
  date_start: string;
  date_end: string;
  periods: HoursPeriod[];
  reason: string | null;
}

/** `PUT /api/venue/calendar-amended-hours` bodies: consecutive dates with the same hours go together. */
export function amendedRuns(calendar: Pick<CalendarLike, 'availability_exceptions'>, days: readonly DayExtension[]): AmendedRun[] {
  const runs: AmendedRun[] = [];
  for (const day of [...days].sort((a, b) => a.key.localeCompare(b.key))) {
    const periods = asStartEnd(day.next);
    const stored = calendarDateOverride(calendar, day.key) as { reason?: string | null } | null | undefined;
    const reason = typeof stored?.reason === 'string' ? stored.reason : null;
    const last = runs[runs.length - 1];
    if (
      last &&
      addDays(last.date_end, 1) === day.key &&
      last.reason === reason &&
      JSON.stringify(last.periods) === JSON.stringify(periods)
    ) {
      last.date_end = day.key;
    } else {
      runs.push({ date_start: day.key, date_end: day.key, periods, reason });
    }
  }
  return runs;
}

export interface BlockWrite {
  /** Set when a special day saved for exactly this date is made longer, rather than a new one added. */
  id?: string;
  date_start: string;
  date_end: string;
  override_periods: { open: string; close: string }[];
}

/**
 * Special days (`/api/venue/availability-blocks`) that open the business for the offered dates. The
 * shortest range wins where two cover a date, so a date that already has different hours gets a day of
 * its own, and the entry for just that date, if there is one, is changed instead of adding another.
 */
export function openingBlockWrites(blocks: readonly VenueWideBlock[], days: readonly DayExtension[]): BlockWrite[] {
  const amended = blocks.filter((b) => b.service_id == null && b.block_type === 'amended_hours');
  const writes: (BlockWrite & { joins: boolean })[] = [];
  for (const day of [...days].sort((a, b) => a.key.localeCompare(b.key))) {
    const override_periods = asOpenClose(day.next);
    const covering = amended.filter((b) => b.date_start <= day.key && day.key <= b.date_end);
    const own = covering.find((b) => b.date_start === day.key && b.date_end === day.key);
    const last = writes[writes.length - 1];
    if (
      covering.length === 0 &&
      last?.joins &&
      addDays(last.date_end, 1) === day.key &&
      JSON.stringify(last.override_periods) === JSON.stringify(override_periods)
    ) {
      last.date_end = day.key;
      continue;
    }
    writes.push({
      ...(own ? { id: own.id } : {}),
      date_start: day.key,
      date_end: day.key,
      override_periods,
      joins: covering.length === 0,
    });
  }
  return writes.map(({ joins: _joins, ...write }) => write);
}
