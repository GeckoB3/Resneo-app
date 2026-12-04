/**
 * Words for the saved offline diary (AP-7). Plain, second person, no em-dashes.
 */
import { calendarDateInTimeZone } from '@/lib/dates/venue-dates';
import { getDateTimeFormat } from '@/lib/dates/formatters';

/** "14:05" when saved today (the venue's day), else "14:05 on Tue 2 Dec". */
export function formatSavedAt(savedAtIso: string, timeZone: string, now: Date = new Date()): string {
  const saved = new Date(savedAtIso);
  const time = getDateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(saved);
  if (calendarDateInTimeZone(saved, timeZone) === calendarDateInTimeZone(now, timeZone)) return time;
  const day = getDateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone }).format(saved);
  return `${time} on ${day}`;
}

/** The line the saved diary shows at the top, word for word from the UX plan. */
export function offlineDiaryBannerText(savedAtLabel: string): string {
  return `You're offline. Showing your diary as it was at ${savedAtLabel}. Changes are paused until you reconnect.`;
}

export const OFFLINE_DIARY_NONE_TITLE = 'Your diary is not saved on this phone yet';
export const OFFLINE_DIARY_NONE_MESSAGE =
  "You're offline. Each time your diary loads with a connection, today and tomorrow are saved on this phone so you can still see them offline.";
export const OFFLINE_DIARY_EMPTY_DAY = 'No appointments saved for this day.';
/** A build that cannot keep the offline diary (before the store build that adds it). */
export const OFFLINE_DIARY_UNAVAILABLE_TITLE = "You're offline";
export const OFFLINE_DIARY_UNAVAILABLE_MESSAGE = 'Your diary will show again when you reconnect.';

/** "10:00 to 11:00", or the start alone when no end was sent. */
export function timeRangeLabel(start: string, end: string): string {
  return end ? `${start} to ${end}` : start;
}

/** "Working 09:00 to 17:00", "Working 09:00 to 12:00 and 13:00 to 17:00" or "Not working". */
export function workingHoursLabel(hours: readonly { start: string; end: string }[]): string {
  if (hours.length === 0) return 'Not working';
  return `Working ${hours.map((h) => timeRangeLabel(h.start, h.end)).join(' and ')}`;
}
