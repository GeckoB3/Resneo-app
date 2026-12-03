import { ApiError } from '@/lib/api/client';
import { formatShortDay } from '@/lib/dates/venue-dates';

/**
 * Time off over existing appointments (web UX review DD-19, Docs/MOBILE_API.md "Time off over
 * existing bookings"). `POST` and `PATCH /api/venue/practitioner-leave` refuse time off that covers
 * live appointments with 409 `LEAVE_OVER_BOOKINGS` and the list; sent again with
 * `confirm_clashes: true` they save it and answer the same list. The server never moves, cancels or
 * messages those appointments: staff open each one from the list to move it or tell the client.
 * An older web sends no list, and its 409 is shown as before (its `error` sentence).
 */
export interface LeaveClash {
  key: string;
  booking_id: string;
  booking_ids?: string[];
  booking_date: string;
  booking_time: string;
  end_time?: string | null;
  calendar_id?: string | null;
  calendar_name?: string | null;
  client_name: string;
  service_name?: string | null;
  guest_id?: string | null;
  status?: string;
}

export interface LeaveClashFields {
  clashes?: LeaveClash[];
  clashes_total?: number;
  clashes_truncated?: boolean;
}

export interface LeaveClashList {
  clashes: LeaveClash[];
  total: number;
  truncated: boolean;
}

/** The list from a 409 or a save, or null when the body carries none (an older web). */
export function leaveClashesFrom(body: unknown): LeaveClashList | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as LeaveClashFields;
  if (!Array.isArray(b.clashes)) return null;
  const clashes = b.clashes.filter(
    (c): c is LeaveClash => !!c && typeof c === 'object' && typeof c.booking_id === 'string' && !!c.booking_id,
  );
  const total = typeof b.clashes_total === 'number' && b.clashes_total >= clashes.length ? b.clashes_total : clashes.length;
  return { clashes, total, truncated: b.clashes_truncated === true };
}

/** A 409 that asks to save over appointments, with the list to show. Null for anything else. */
export function leaveOverBookings(error: unknown): LeaveClashList | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const body = error.body as { code?: unknown } | undefined;
  if (body?.code !== 'LEAVE_OVER_BOOKINGS') return null;
  const list = leaveClashesFrom(body);
  return list && list.clashes.length > 0 ? list : null;
}

export const LEAVE_CLASH_COPY = {
  title: (n: number) => (n === 1 ? 'This appointment is in that time' : `These ${n} appointments are in that time`),
  question: 'Save the time off anyway? The appointments stay where they are; you can move or cancel them next.',
  save: 'Save time off',
  back: 'Go back',
  saved: (n: number) =>
    n === 1 ? 'Time off saved. 1 appointment is still in that time.' : `Time off saved. ${n} appointments are still in that time.`,
  savedHint: 'Open one to move it, or to message the client.',
  more: (n: number) => `And ${n} more.`,
  done: 'Done',
  openHint: 'Opens the appointment',
} as const;

/** "Tue 15 Dec, 10:00–11:00", the line's when. */
export function clashWhen(clash: LeaveClash): string {
  const start = clash.booking_time?.slice(0, 5) ?? '';
  const end = clash.end_time ? clash.end_time.slice(0, 5) : '';
  return `${formatShortDay(clash.booking_date)}, ${end ? `${start}–${end}` : start}`;
}

/** "Ada Lovelace · Cut and colour", the line's who and what. */
export function clashWhat(clash: LeaveClash): string {
  return [clash.client_name, clash.service_name].filter(Boolean).join(' · ');
}
