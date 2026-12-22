/**
 * Reads the stored weekly hours of calendars and the business into `hours-offer.ts`, and turns a
 * chosen offer back into what the save route takes (web `src/lib/calendar/hours-offer-stored.ts`,
 * the weekly half of the business's side; `hours-offer-dated.ts` has the rest). Pure: no requests,
 * see `lib/queries/useOpenCalendarsForLonger.ts`.
 */
import { effectiveWorkingHoursForDate, schedulePeriodHasEnded, scheduleForRow } from '@/lib/calendar/working-hours-rota';
import type { CalendarLike } from '@/lib/calendar/hours-mismatch';
import type { OpeningHours } from '@/types/venue';

import {
  calendarOffers,
  clock,
  joinSpans,
  type BusinessSpans,
  type CalendarOffer,
  type DayExtension,
  type MinuteSpan,
} from './hours-offer';

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const LEGACY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** Sunday first, as the web lists the week. */
export const WEEK = [0, 1, 2, 3, 4, 5, 6];

export type WeeklyHours = Record<string, { start: string; end: string }[]>;

/** The calendars hours offers are about: working ones, and not rooms (they have hours of their own). */
export function offerCalendars<T extends CalendarLike>(calendars: readonly T[]): T[] {
  return calendars.filter((c) => c.is_active !== false && c.calendar_type !== 'resource');
}

function minutes(hhmm: string | undefined): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN;
}

export function spansOf(
  periods: readonly { open?: string; close?: string; start?: string; end?: string }[] | null | undefined,
): MinuteSpan[] {
  if (!Array.isArray(periods)) return [];
  return joinSpans(
    periods
      .map((p) => ({ start: minutes(p.open ?? p.start), end: minutes(p.close ?? p.end) }))
      .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end)),
  );
}

/** Hours never set limit nothing (null); inside a set week a missing day is closed, as the server reads it. */
export function businessWeekday(hours: OpeningHours | null | undefined, dow: number): BusinessSpans {
  if (!hours || typeof hours !== 'object' || Object.keys(hours).length === 0) return null;
  const day = (hours as Record<string, unknown>)[String(dow)] as
    | { closed?: boolean; periods?: { open: string; close: string }[]; open?: string; close?: string }
    | null
    | undefined;
  if (!day || day.closed === true) return [];
  return Array.isArray(day.periods) ? spansOf(day.periods) : spansOf([{ open: day.open, close: day.close }]);
}

export function weekdaySpans(hours: WeeklyHours | null | undefined, dow: number): MinuteSpan[] {
  return spansOf(hours?.[String(dow)] ?? hours?.[LEGACY_KEYS[dow]!]);
}

export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dowOf(ymd: string): number {
  return new Date(`${ymd}T12:00:00Z`).getUTCDay();
}

/** After the weekly opening hours changed: the calendars that still finish earlier or start later. */
export function weeklyCalendarOffers(
  calendars: readonly CalendarLike[],
  before: OpeningHours | null | undefined,
  after: OpeningHours | null | undefined,
  today: string,
): CalendarOffer[] {
  return calendarOffers(
    offerCalendars(calendars).map((calendar) => {
      // Only a plan that covers this week: one that starts later still leaves the weekly hours in charge now.
      const plannedAhead = (scheduleForRow(calendar)?.periods ?? []).some(
        (p) => !schedulePeriodHasEnded(p, today) && p.from <= addDays(today, 6),
      );
      return {
        id: calendar.id,
        name: calendar.name,
        plannedAhead,
        days: WEEK.filter((dow) => !calendar.days_off?.includes(LEGACY_KEYS[dow]!)).map((dow) => {
          // Hours planned ahead replace the weekly ones, so they are what is compared: this week's.
          const hours = plannedAhead
            ? effectiveWorkingHoursForDate(calendar, addDays(today, (dow - dowOf(today) + 7) % 7))
            : calendar.working_hours;
          return {
            key: String(dow),
            label: DAY_NAMES[dow]!,
            calendar: weekdaySpans(hours as WeeklyHours | null | undefined, dow),
            businessBefore: businessWeekday(before, dow),
            businessAfter: businessWeekday(after, dow),
          };
        }),
      };
    }),
  );
}

/** A calendar's week with the offered days made longer; every other day as it is stored now. */
export function extendWorkingHours(stored: WeeklyHours | null | undefined, days: readonly DayExtension[]): WeeklyHours {
  const next: WeeklyHours = { ...(stored ?? {}) };
  for (const day of days) {
    const dow = Number(day.key);
    next[day.key] = joinSpans([...weekdaySpans(stored, dow), ...day.next]).map((s) => ({
      start: clock(s.start),
      end: clock(s.end),
    }));
    delete next[LEGACY_KEYS[dow]!];
  }
  return next;
}
