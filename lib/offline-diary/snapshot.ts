/**
 * The offline diary (AP-7, UX plan Phase 6): what is kept, and how it is read back.
 *
 * A small, read-only copy of today's and tomorrow's diary for the signed-in site, so a front desk
 * that loses signal (or opens the app with none) still sees who is coming in. Built from the same
 * `GET /api/venue/calendar-grid` answer the Calendar tab draws, cut down to what a list needs:
 * times, client, service, calendar, status, blocked time and working hours.
 *
 * Deliberately NOT kept: payment state, card state, deposits, prices, notes, compliance and
 * health-form content, photos. A client's phone number is kept only when the booking's detail was
 * already loaded on this phone and the viewer may see contact details.
 *
 * Pure: no storage, no React. `store.ts` encrypts and saves it; `useOfflineDiarySaver` fills it.
 */
import type { VenueDayHours } from '@/lib/calendar/venue-closures';
import { addDaysToDateStr } from '@/lib/dates/venue-dates';
import type { CalendarGridResponse } from '@/types/calendar-grid';

/** Bumped when the shape changes; an older copy is thrown away rather than misread. */
export const OFFLINE_DIARY_VERSION = 1;

/** A copy older than this is never shown, and is deleted when found. */
export const OFFLINE_DIARY_MAX_AGE_MS = 48 * 60 * 60 * 1000;

export type OfflineDiaryBooking = {
  id: string;
  /** HH:mm */
  startTime: string;
  /** HH:mm, or '' when the server sent none. */
  endTime: string;
  guestName: string;
  serviceName: string;
  status: string;
  /** The client has been marked as arrived. */
  arrived: boolean;
  /** "Person 1" and so on, on a group booking. */
  personLabel: string | null;
  /** Only when already loaded on this phone and not hidden from this viewer. */
  phone: string | null;
};

export type OfflineDiaryBlock = {
  startTime: string;
  endTime: string;
  reason: string | null;
};

export type OfflineDiaryCalendar = {
  id: string;
  name: string;
  workingHours: { start: string; end: string }[];
  bookings: OfflineDiaryBooking[];
  blocks: OfflineDiaryBlock[];
};

export type OfflineDiaryDay = {
  /** YYYY-MM-DD, the venue's calendar day. */
  date: string;
  calendars: OfflineDiaryCalendar[];
};

export type OfflineDiarySnapshot = {
  v: typeof OFFLINE_DIARY_VERSION;
  /** The signed-in person it was saved for. */
  userId: string;
  /** The site it belongs to: the chosen site's id, or 'home'. */
  siteKey: string;
  venueName: string | null;
  timeZone: string;
  /** ISO time it was last refreshed from the server. */
  savedAt: string;
  days: OfflineDiaryDay[];
};

/** Statuses that are not on the day's diary any more. */
const OFF_DIARY_STATUSES = new Set(['Cancelled']);

/** The two days kept: the venue's today and tomorrow. */
export function offlineDiaryDates(today: string): [string, string] {
  return [today, addDaysToDateStr(today, 1)];
}

function toMinutes(hm: string): number {
  const [h, m] = hm.slice(0, 5).split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * A calendar's hours cut to when the business is open that day, as the live diary's column header
 * shows them (`columnHoursLabel`). The grid sends the calendar's own hours (say 09:00 to 22:00), so
 * without this the offline diary said "Working 09:00 to 22:00" on a day the business shuts at
 * 18:00 (found on a phone, 3 Dec 2026). Unknown business hours set no limit, as live.
 */
export function workingHoursWithinBusiness(
  hours: readonly { start: string; end: string }[],
  venue: VenueDayHours | null | undefined,
): { start: string; end: string }[] {
  const own = hours.filter((h) => h.start && h.end).map((h) => ({ start: h.start.slice(0, 5), end: h.end.slice(0, 5) }));
  if (!venue || venue.kind === 'unknown') return own;
  const open = venue.kind === 'closed' ? [] : venue.periods;
  const out: { start: number; end: number }[] = [];
  for (const h of own) {
    for (const v of open) {
      const start = Math.max(toMinutes(h.start), v.start);
      const end = Math.min(toMinutes(h.end), v.end);
      if (end > start) out.push({ start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start).map((r) => ({ start: hhmm(r.start), end: hhmm(r.end) }));
}

/**
 * Cut a calendar-grid answer down to the kept days and fields. `phoneFor` supplies a phone number
 * for a booking whose detail is already loaded (null otherwise). `venueHoursFor` gives the
 * business's hours on a date, so working hours are saved as the live diary shows them.
 */
export function buildOfflineDays(
  grid: CalendarGridResponse,
  dates: readonly string[],
  phoneFor: (bookingId: string) => string | null = () => null,
  venueHoursFor: (date: string) => VenueDayHours | null = () => null,
): OfflineDiaryDay[] {
  const wanted = new Set(dates);
  const byDate = new Map<string, OfflineDiaryCalendar[]>();
  for (const calendar of grid.calendars ?? []) {
    for (const day of calendar.dates ?? []) {
      if (!wanted.has(day.date)) continue;
      const bookings = (day.bookings ?? [])
        .filter((b) => !OFF_DIARY_STATUSES.has(b.status))
        .map<OfflineDiaryBooking>((b) => ({
          id: b.id,
          startTime: b.startTime,
          endTime: b.endTime ?? '',
          guestName: b.guestName,
          serviceName: b.serviceName,
          status: b.status,
          arrived: Boolean(b.client_arrived_at),
          personLabel: b.person_label ?? null,
          phone: phoneFor(b.id),
        }))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      const blocks = (day.blocks ?? [])
        .map<OfflineDiaryBlock>((block) => ({
          startTime: block.startTime,
          endTime: block.endTime,
          reason: block.reason ?? null,
        }))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      const list = byDate.get(day.date) ?? [];
      list.push({
        id: calendar.calendarId,
        name: calendar.calendarName,
        workingHours: workingHoursWithinBusiness(day.workingHours ?? [], venueHoursFor(day.date)),
        bookings,
        blocks,
      });
      byDate.set(day.date, list);
    }
  }
  return [...byDate.entries()]
    .map(([date, calendars]) => ({ date, calendars }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The newer days win, date by date; days before `today` are dropped, and so is anything past
 * tomorrow. A day the newer answer does not cover keeps what was saved for it.
 */
export function mergeOfflineDays(
  saved: readonly OfflineDiaryDay[],
  fresh: readonly OfflineDiaryDay[],
  today: string,
): OfflineDiaryDay[] {
  const keep = new Set(offlineDiaryDates(today));
  const byDate = new Map<string, OfflineDiaryDay>();
  for (const day of saved) if (keep.has(day.date)) byDate.set(day.date, day);
  for (const day of fresh) if (keep.has(day.date)) byDate.set(day.date, day);
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Older than 48 hours (or a time that cannot be read). */
export function isOfflineDiaryExpired(snapshot: Pick<OfflineDiarySnapshot, 'savedAt'>, now: Date): boolean {
  const saved = Date.parse(snapshot.savedAt);
  if (!Number.isFinite(saved)) return true;
  return now.getTime() - saved > OFFLINE_DIARY_MAX_AGE_MS;
}

/** The saved days still worth showing: today (the venue's) and tomorrow, never a past day. */
export function offlineDaysToShow(snapshot: OfflineDiarySnapshot, today: string): OfflineDiaryDay[] {
  const keep = new Set(offlineDiaryDates(today));
  return snapshot.days.filter((day) => keep.has(day.date));
}

/** A parsed value that really is a snapshot of this version (anything else is thrown away). */
export function isOfflineDiarySnapshot(value: unknown): value is OfflineDiarySnapshot {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<OfflineDiarySnapshot>;
  return (
    v.v === OFFLINE_DIARY_VERSION &&
    typeof v.userId === 'string' &&
    typeof v.siteKey === 'string' &&
    typeof v.timeZone === 'string' &&
    typeof v.savedAt === 'string' &&
    Array.isArray(v.days)
  );
}
