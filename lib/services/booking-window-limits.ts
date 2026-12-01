/**
 * How far the booking rules on a service, class, event or resource may be set (owner, 1 Dec 2026,
 * BS-10): up to two years ahead, and up to 30 days' notice to book or to cancel. They were 365
 * days and 168 hours. A copy of the web's `src/lib/booking/booking-window-limits.ts`: keep the two
 * in step.
 */
export const MAX_ADVANCE_DAYS_LIMIT = 730;
export const NOTICE_HOURS_LIMIT = 720;

/** The unit a notice field is shown in. The value is always stored in hours. */
export type NoticeUnit = 'hours' | 'days';

/** Whole days when the stored hours are a whole number of days (24, 48, 336), otherwise hours. */
export function defaultNoticeUnit(hours: number): NoticeUnit {
  return Number.isFinite(hours) && hours >= 24 && hours % 24 === 0 ? 'days' : 'hours';
}

/** The text shown in the field for the stored hours text ('' stays ''). */
export function noticeFieldText(hoursText: string, unit: NoticeUnit): string {
  if (unit === 'hours' || hoursText.trim() === '') return hoursText;
  const hours = Number(hoursText);
  return Number.isFinite(hours) ? String(Math.round(hours / 24)) : hoursText;
}

/**
 * The hours text to keep for what was typed. Days are multiplied out; anything that is not a whole
 * number is kept as typed so the save check can refuse it in plain words.
 */
export function noticeHoursTextFromField(typed: string, unit: NoticeUnit): string {
  const t = typed.trim();
  if (unit === 'hours' || t === '' || !/^\d+$/.test(t)) return typed;
  return String(Number(t) * 24);
}

/** The hours text kept when the unit is switched: to days rounds to the nearest whole day. */
export function noticeHoursTextOnUnitSwitch(hoursText: string, to: NoticeUnit): string {
  if (to === 'hours' || hoursText.trim() === '') return hoursText;
  const hours = Number(hoursText);
  return Number.isFinite(hours) ? String(Math.round(hours / 24) * 24) : hoursText;
}

/** The save check's sentence for a notice outside the limits, or null when it is fine. */
export function noticeHoursProblem(label: string, hours: number): string | null {
  if (!Number.isInteger(hours) || hours < 0 || hours > NOTICE_HOURS_LIMIT) {
    return `${label} must be from 0 hours to 30 days.`;
  }
  return null;
}

/** The save check's sentence for book ahead outside the limits, or null when it is fine. */
export function advanceDaysProblem(label: string, days: number): string | null {
  if (!Number.isInteger(days) || days < 1 || days > MAX_ADVANCE_DAYS_LIMIT) {
    return `${label} must be 1 to ${MAX_ADVANCE_DAYS_LIMIT} days.`;
  }
  return null;
}
