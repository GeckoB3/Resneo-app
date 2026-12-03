/**
 * The line under a calendar's name in the diary's column header (the owner's ask, 2026-09-11; web
 * UX review AP-14, web `column-hours-label.tsx`).
 *
 * Two sets of hours meet here: the calendar's own working hours for the day and the business's
 * opening hours. Only their overlap can be booked, and the grid shades the rest as closed. The app
 * used to print the calendar's own hours ("09:00–22:00") beside shading that said 18:00 onwards
 * was closed. It now shows what the web shows: the hours the calendar is working AND the business
 * is open ("09:00–18:00"), "Closed" when the calendar is not working, or "Closed (outside business
 * hours)" when none of its hours fall inside the business's. When the two differ, `title` says both
 * ("Calendar hours 09:00–22:00. Business open 09:00–18:00."); the web shows it as a tooltip, the app
 * reads it out to screen readers with the line.
 */
import type { VenueDayHours } from '@/lib/calendar/venue-closures';

export interface HoursRangeLike {
  /** HH:mm[:ss] */
  start: string;
  end: string;
}

export interface ColumnHoursLabel {
  label: string;
  /** Only when the calendar's own hours and the business's differ. */
  title?: string;
}

type Minutes = { start: number; end: number };

function toMinutes(hm: string): number {
  const [h, m] = hm.slice(0, 5).split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function rangesLine(ranges: readonly Minutes[]): string {
  return [...ranges]
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start)
    .map((r) => `${hhmm(r.start)}–${hhmm(r.end)}`)
    .join(', ');
}

/**
 * `hours`: the calendar's resolved hours for the date. `venue`: the business's hours that day; an
 * unknown (or missing) answer sets no limit, as the grid then shades nothing.
 */
export function columnHoursLabel(
  hours: readonly HoursRangeLike[] | null | undefined,
  venue?: VenueDayHours | null,
): ColumnHoursLabel {
  const calendar: Minutes[] = (hours ?? [])
    .filter((r) => r.start && r.end)
    .map((r) => ({ start: toMinutes(r.start), end: toMinutes(r.end) }));
  const own = rangesLine(calendar);
  if (!own) return { label: 'Closed' };
  if (!venue || venue.kind === 'unknown') return { label: own };
  const open: readonly Minutes[] = venue.kind === 'closed' ? [] : venue.periods;
  const overlap: Minutes[] = [];
  for (const r of calendar) {
    for (const v of open) {
      const start = Math.max(r.start, v.start);
      const end = Math.min(r.end, v.end);
      if (end > start) overlap.push({ start, end });
    }
  }
  const bookable = rangesLine(overlap);
  if (bookable === own) return { label: own };
  const business = rangesLine(open);
  const title = business
    ? `Calendar hours ${own}. Business open ${business}.`
    : `Calendar hours ${own}. The business is closed on this day.`;
  if (!bookable) return { label: 'Closed (outside business hours)', title };
  return { label: bookable, title };
}

/** The line alone (kept for callers that have no business hours to hand). */
export function workingHoursLabel(hours: readonly HoursRangeLike[] | null | undefined): string {
  return columnHoursLabel(hours).label;
}
