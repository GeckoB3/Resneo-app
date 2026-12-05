/**
 * Why the diary says no to a drop or a slot tap (codebase health plan 5.5.3): a window that lands on
 * another client's booking, a visit's service overlapping its own siblings, a paused calendar's
 * column, and someone else's column for a View only or Hidden person. Pure; moved verbatim from the
 * useCallback bodies of `app/(app)/(tabs)/index.tsx`, which still owns the callbacks and the toasts.
 */
import { CONFLICT_IGNORED_STATUSES } from '@/components/calendar/CalendarDayGrid';
import { timeToMinutes } from '@/components/calendar/grid-layout';
import { visitTwoPlacesNote } from '@/lib/booking/visit-overlaps';
import { pausedColumnCreateMessage } from '@/lib/calendar/diary-columns';
import { DEFAULT_SERVICE_MINUTES } from '@/lib/calendar/diary-screen';
import { diarySlotAnswer } from '@/lib/calendar/diary-view-only';
import { ownSiblingOverlaps } from '@/lib/calendar/visit-siblings';
import { ROLES_COPY } from '@/lib/roles/roles';
import type { CalendarGridBooking } from '@/types/calendar-grid';

/** One live booking on the anchor day, own or partner, with the raw calendar it sits on and its name. */
export interface DiaryDayRow {
  booking: CalendarGridBooking;
  calendarId: string | null;
  calendarName: string | null;
}

/**
 * Where a service of a visit now overlaps its own siblings (split-visit plan
 * G13, G16), across every column of the day: `twoPlaces` is the note when one
 * is with someone else ("Gel Manicure with Steph is at 10:45, so the client
 * would be in two places."), `sameColumn` counts those on its own column.
 */
export function visitSiblingOverlap(
  anchorDayRows: DiaryDayRow[],
  params: {
    bookingId: string;
    groupBookingId: string;
    startMin: number;
    endMin: number;
    /** The raw calendar it lands on. */
    calendarId: string | null;
  },
): { twoPlaces: string | null; sameColumn: number; otherColumns: number } {
  const calendarOf = new Map(anchorDayRows.map((r) => [r.booking.id, r]));
  const { sameColumn, otherColumns } = ownSiblingOverlaps({
    moved: { id: params.bookingId, group_booking_id: params.groupBookingId },
    startMin: params.startMin,
    endMin: params.endMin,
    columnId: params.calendarId,
    rows: anchorDayRows.map((r) => r.booking),
    columnIdOf: (row) => calendarOf.get(row.id)?.calendarId ?? null,
    spanMinutesOf: (row) => {
      const { endTime, startTime } = row;
      return endTime && timeToMinutes(endTime) > timeToMinutes(startTime)
        ? timeToMinutes(endTime) - timeToMinutes(startTime)
        : DEFAULT_SERVICE_MINUTES;
    },
    toMinutes: timeToMinutes,
  });
  const elsewhere = otherColumns[0];
  const twoPlaces = elsewhere
    ? visitTwoPlacesNote({
        serviceName: elsewhere.serviceName,
        personName: calendarOf.get(elsewhere.id)?.calendarName ?? null,
        start: elsewhere.startTime,
      })
    : null;
  return { twoPlaces, sameColumn: sameColumn.length, otherColumns: otherColumns.length };
}

/**
 * Whether the window `[startMin, endMin)` on `calendarId` lands on some OTHER
 * client's booking there, as opposed to only on the visit's own services.
 */
export function landsOnAnotherBooking(
  anchorDayRows: DiaryDayRow[],
  params: { bookingId: string; groupBookingId: string; startMin: number; endMin: number; calendarId: string },
): boolean {
  return anchorDayRows.some(({ booking: b, calendarId }) => {
    if (calendarId !== params.calendarId || b.id === params.bookingId) return false;
    if (CONFLICT_IGNORED_STATUSES.has(b.status)) return false;
    if (b.group_booking_id?.trim() === params.groupBookingId && !b.person_label?.trim()) return false;
    const s = timeToMinutes(b.startTime);
    const e =
      b.endTime && timeToMinutes(b.endTime) > s ? timeToMinutes(b.endTime) : s + DEFAULT_SERVICE_MINUTES;
    return params.startMin < e && s < params.endMin;
  });
}

/**
 * A paused calendar's column is drawn so what is already booked on it is not
 * missed. It takes nothing new, so an empty slot there opens no menu and says
 * why instead (R44-3; the server would refuse the booking anyway). The
 * sentence to show when the tap was on a paused column, or null.
 */
export function pausedColumnRefusal(
  pausedColumnNameById: ReadonlyMap<string, string>,
  calendarId: string | null | undefined,
): string | null {
  const pausedName = calendarId ? pausedColumnNameById.get(calendarId) : undefined;
  if (!pausedName) return null;
  return pausedColumnCreateMessage(pausedName);
}

/**
 * View only and Hidden (roles plan §5.11): someone else's column takes no new booking from this
 * person, so an empty slot there says so instead of opening the menu. A column that hosts a
 * resource still opens it, for its "Book <resource>" entries (resources keep today's rules); the
 * sheet then leaves out New booking, Walk-in and Block time. The sentence to show, or null.
 */
export function othersColumnRefusal(
  diary: Parameters<typeof diarySlotAnswer>[0],
  calendarId: string | null | undefined,
  activeResources: readonly { display_on_calendar_id: string | null }[],
): string | null {
  const hostsResource =
    !!calendarId && activeResources.some((r) => r.display_on_calendar_id === calendarId);
  if (diarySlotAnswer(diary, calendarId, hostsResource) !== 'refuse') return null;
  return ROLES_COPY['diary.new'];
}
