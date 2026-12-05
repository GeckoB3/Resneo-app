/**
 * The diary's hold-drag commits (codebase health plan 5.5.4): a drag or resize on a bar becomes one
 * reschedule PATCH, or for one service of a multi-service visit one visit-schedule request, with an
 * optimistic grid patch, the Notify / Undo prompt after, and the refusal in plain words on failure.
 * Moved verbatim from `app/(app)/(tabs)/index.tsx`, its hooks in the order they ran there; the
 * screen hands in what it reads from the day.
 */
import type { QueryClient } from '@tanstack/react-query';
import type { Dispatch, SetStateAction } from 'react';
import { useCallback } from 'react';

import type { RescheduleTarget } from '@/components/calendar/RescheduleSheet';
import { minutesToTime, timeToMinutes } from '@/components/calendar/grid-layout';
import { ApiError } from '@/lib/api/client';
import { visitEditTargetForService, type AppointmentVisit } from '@/lib/booking/appointment-visit';
import { guestNotifyPlanForChange } from '@/lib/booking/modification-notify';
import { explainModificationRefusal } from '@/lib/booking/modification-refusal';
import { visitOverlapNote } from '@/lib/booking/visit-overlaps';
import { visitScheduleRequest } from '@/lib/booking/visit-schedule-request';
import { pausedColumnChangeRefusal } from '@/lib/calendar/diary-columns';
import { DEFAULT_SERVICE_MINUTES, isMovableBooking } from '@/lib/calendar/diary-screen';
import { SAME_COLUMN_VISIT_OVERLAP_NOTE } from '@/lib/calendar/move-notice';
import type { useDiaryMoveNotice } from '@/lib/calendar/diary/useDiaryMoveNotice';
import { linkedColumnPractitionerIdForPatch } from '@/lib/linked/linked-calendar-view';
import type { useRescheduleBookingById } from '@/lib/queries/useBookingMutations';
import {
  applyOptimisticGridPatch,
  revertCalendarGridBookings,
  type CalendarBookingPatch,
} from '@/lib/queries/useCalendarQuickActions';
import type { useVisitScheduleById } from '@/lib/queries/useVisitMutations';
import { accessRefusalMessage } from '@/lib/roles/roles';
import type { useToast } from '@/providers/ToastProvider';
import type { CalendarGridBooking } from '@/types/calendar-grid';

export interface DiaryDragCommitInput {
  /** The day the diary is on ("YYYY-MM-DD"). */
  anchor: string;
  /** Every live booking on the anchor day, own and partner, with its raw calendar. */
  anchorDayRows: { booking: CalendarGridBooking; calendarId: string | null; calendarName: string | null }[];
  visitSiblingOverlap: (params: {
    bookingId: string;
    groupBookingId: string;
    startMin: number;
    endMin: number;
    calendarId: string | null;
  }) => { twoPlaces: string | null; sameColumn: number; otherColumns: number };
  landsOnAnotherBooking: (params: {
    bookingId: string;
    groupBookingId: string;
    startMin: number;
    endMin: number;
    calendarId: string;
  }) => boolean;
  findBookingOnAnchor: (bookingId: string) => CalendarGridBooking | null;
  findVisitOnAnchor: (bookingId: string) => { groupBookingId: string; visit: AppointmentVisit } | null;
  /** The paused calendar a booking on the anchor sits on, else null. */
  pausedHomeNameOf: (bookingId: string) => string | null;
  rescheduleById: ReturnType<typeof useRescheduleBookingById>;
  visitScheduleById: ReturnType<typeof useVisitScheduleById>;
  raiseChangeNotice: ReturnType<typeof useDiaryMoveNotice>['raiseChangeNotice'];
  setPendingActionIds: Dispatch<SetStateAction<Set<string>>>;
  removePending: (bookingId: string) => void;
  toast: ReturnType<typeof useToast>;
  queryClient: QueryClient;
}

export function useDiaryDragCommit({
  anchor,
  anchorDayRows,
  visitSiblingOverlap,
  landsOnAnotherBooking,
  findBookingOnAnchor,
  findVisitOnAnchor,
  pausedHomeNameOf,
  rescheduleById,
  visitScheduleById,
  raiseChangeNotice,
  setPendingActionIds,
  removePending,
  toast,
  queryClient,
}: DiaryDragCommitInput) {
  /**
   * Commit a drag on a merged visit bar: one request for every service.
   *
   * The single-booking path below cannot serve this. It PATCHes one row, and a
   * visit's rows are separate bookings — moving the one the bar is keyed on takes
   * the visit's head away and leaves its tail behind.
   */
  const commitVisitDrag = useCallback(
    (input: {
      groupBookingId: string;
      /** The service being moved or resized: the row the request names and the email is sent against. */
      bookingId: string;
      guestName: string;
      /** "HH:mm:ss" */
      time: string;
      /** Only on a resize: the bar's new height, this service's new length. */
      durationMinutes?: number;
      practitionerId?: string;
      /** `visit.services` holds exactly the row being changed. */
      previousTarget: RescheduleTarget;
    }) => {
      const notifyPlan = guestNotifyPlanForChange({
        previousDate: input.previousTarget.date,
        nextDate: anchor,
        previousTime: input.previousTarget.time,
        nextTime: input.time,
      });
      /**
       * The visit's own services where it lands (split-visit plan G13, G16),
       * read from the day as it stands at the drop, across every column. A
       * service may land on its own siblings, on purpose or not, but never
       * silently: the note follows the save.
       */
      const movedStart = timeToMinutes(input.time);
      const movedSpan =
        input.durationMinutes ?? input.previousTarget.durationMinutes ?? DEFAULT_SERVICE_MINUTES;
      const landingCalendarId =
        input.practitionerId ??
        anchorDayRows.find((r) => r.booking.id === input.bookingId)?.calendarId ??
        null;
      const movedWindow = {
        bookingId: input.bookingId,
        groupBookingId: input.groupBookingId,
        startMin: movedStart,
        endMin: movedStart + movedSpan,
      };
      const siblingOverlap = visitSiblingOverlap({ ...movedWindow, calendarId: landingCalendarId });
      /**
       * A drop on another column where one of the visit's own services sits:
       * allowed with the note, as the web allows it (G16). The server checks a
       * cross-column move against that column's bookings, siblings included, so
       * the overlap is waved through only when nothing but the visit's own
       * services is there; another client's booking still gets the server's
       * refusal.
       */
      const ontoOwnSibling =
        input.practitionerId !== undefined &&
        siblingOverlap.sameColumn > 0 &&
        !landsOnAnotherBooking({ ...movedWindow, calendarId: input.practitionerId });
      setPendingActionIds((prev) => new Set([...prev, input.bookingId]));
      void (async () => {
        // Same optimistic row patch as `commitDrag` (see the note there): the
        // named service takes its dropped start and length in the grid cache
        // before the request, so the bar never falls back to the old shape
        // while the reconcile refetch is on its way.
        const span = input.durationMinutes ?? input.previousTarget.durationMinutes;
        const optimistic: CalendarBookingPatch | null = input.practitionerId
          ? null
          : {
              startTime: input.time.slice(0, 5),
              ...(span != null ? { endTime: minutesToTime(timeToMinutes(input.time) + span) } : {}),
            };
        const snapshot = optimistic
          ? await applyOptimisticGridPatch(queryClient, [input.bookingId], optimistic)
          : null;
        try {
          const plan = await visitScheduleById.mutateAsync({
            groupBookingId: input.groupBookingId,
            // One service of a visit (web #187): the request names this row
            // alone, so its siblings stay where they are; a resize is this
            // service's new length. No known-rows guard: the grid holds one
            // day and cannot know the visit's other days.
            ...visitScheduleRequest({
              services: input.previousTarget.visit?.services ?? [],
              fromDate: input.previousTarget.date,
              fromTime: input.previousTarget.time,
              toDate: anchor,
              toTime: input.time,
              practitionerId: input.practitionerId,
              fromTotalMinutes: input.previousTarget.durationMinutes,
              toTotalMinutes: input.durationMinutes ?? input.previousTarget.durationMinutes,
              mode: 'services',
              guardKnownRows: false,
            }),
            allow_outside_hours: true,
            // Separate gate; see the restore path above (R17-3).
            allow_during_breaks: true,
            // Same rule as the single-booking path: a same-column drag has already
            // been conflict-checked against the grid (now excluding the visit's own
            // services), a cross-column move has not, so let the server 409 there,
            // unless all it lands on is the visit's own services (G16).
            allow_manual_overlap: input.practitionerId === undefined || ontoOwnSibling,
            // A drag saves and then says where the client would be (G13), as the
            // web's does; Modify is where staff are asked first.
            acknowledge_visit_overlap: true,
            ...(notifyPlan.skip
              ? { skip_booking_modification_guest_notification: true }
              : { defer_modification_guest_notification: true }),
          });
          // Landing on a sibling of the same visit is allowed, as any overlap
          // is, but never silent (web #187). With someone else, the client would
          // be in two places, and the note says where (G13, G16); the server's
          // own reading covers a sibling on a calendar this diary does not hold.
          // The prompt (or the resize toast) carries it: a toast of its own would
          // sit behind the prompt's sheet, or be replaced by the resize toast.
          const overlapNote =
            siblingOverlap.twoPlaces ??
            visitOverlapNote(plan.visit_overlaps) ??
            (siblingOverlap.sameColumn > 0 ? SAME_COLUMN_VISIT_OVERLAP_NOTE : null);
          raiseChangeNotice({
            overlapNote,
            bookingId: input.bookingId,
            guestName: input.guestName,
            previous: input.previousTarget,
            startMoved: notifyPlan.prompt,
            reassigned: input.practitionerId != null,
            lengthChanged: input.durationMinutes != null,
            visitKey: input.groupBookingId,
          });
        } catch (error) {
          if (snapshot) revertCalendarGridBookings(queryClient, snapshot);
          // A 409 names the service and the time it could not take, and says
          // the visit was not moved. Nothing here improves on that, except on
          // a paused calendar, where "Staff not available" hides the cause.
          const message = error instanceof ApiError ? error.message : null;
          toast.error(
            // A roles refusal (View only: 403 DIARY_VIEW_ONLY) in the server's words.
            accessRefusalMessage(error) ??
            pausedColumnChangeRefusal(
              message,
              input.practitionerId ? null : pausedHomeNameOf(input.bookingId),
            ) ??
              message ??
              'Could not move this visit. Try another time.',
          );
        } finally {
          removePending(input.bookingId);
        }
      })();
    },
    [
      anchor,
      anchorDayRows,
      visitSiblingOverlap,
      landsOnAnotherBooking,
      visitScheduleById,
      removePending,
      toast,
      raiseChangeNotice,
      queryClient,
      pausedHomeNameOf,
      // A state setter: stable, listed because it now arrives as an argument.
      setPendingActionIds,
    ],
  );

  const commitDrag = useCallback(
    (input: {
      bookingId: string;
      time: string;
      endTime?: string;
      /** Reassign to a different calendar/practitioner (cross-column drag). */
      practitionerId?: string;
      previousTarget: RescheduleTarget;
      durationChanged: boolean;
    }) => {
      /*
        Derived from the slots themselves: a MOVE defers the guest email so the
        prompt below can offer Notify/Skip, and a RESIZE (same start, new
        length) skips it — the guest is still due at the same time. Both flags
        suppress the send server-side; sending the one that matches the intent
        keeps this readable, and `prompt` is what actually stops the app
        offering to announce a move that never happened.

        A PARTNER'S booking takes the same path as our own. It used to be forced
        down the skip branch with no Notify offer, because the route that
        releases the deferred send looked the booking up under the caller's
        venue id and answered 404 for a partner's. Web #182 loads it through
        `loadStaffAccessibleBooking` and gates on the link grant instead, and
        sends as the OWNER venue — and a column is only draggable when the grant
        is `full_details` + edit, which is exactly that gate. So there is no
        longer a case where the offer could only fail.
      */
      const notifyPlan = guestNotifyPlanForChange({
        previousDate: input.previousTarget.date,
        nextDate: anchor,
        previousTime: input.previousTarget.time,
        nextTime: input.time,
      });
      setPendingActionIds((prev) => new Set([...prev, input.bookingId]));
      void (async () => {
        /**
         * Patch the grid row on the drop, as a status press does. The bar
         * holds its dropped shape itself, but only until the mutation settles:
         * 2.5 s after that, with no new layout from the grid, it snaps home
         * (its error fallback) — and the reconcile refetch can take longer
         * than that, so a resize was seen to revert and then come right. With
         * the row already patched, the grid's layout equals the held shape the
         * moment the drop lands, and the refetch only confirms it. A
         * cross-column move is left to the refetch: the row changes column,
         * which a time patch on the old column cannot express.
         */
        const start = timeToMinutes(input.time);
        const span = input.previousTarget.durationMinutes;
        const optimistic: CalendarBookingPatch | null = input.practitionerId
          ? null
          : {
              startTime: input.time.slice(0, 5),
              ...(input.endTime
                ? { endTime: input.endTime.slice(0, 5) }
                : span != null
                  ? { endTime: minutesToTime(start + span) }
                  : {}),
            };
        const snapshot = optimistic
          ? await applyOptimisticGridPatch(queryClient, [input.bookingId], optimistic)
          : null;
        try {
          await rescheduleById.mutateAsync({
            bookingId: input.bookingId,
            date: anchor,
            time: input.time,
            ...(input.endTime ? { endTime: input.endTime } : {}),
            ...(input.practitionerId ? { practitionerId: input.practitionerId } : {}),
            ...(notifyPlan.skip
              ? { skipGuestNotification: true }
              : { deferGuestNotification: true }),
          });
          // Drop haptic already fired in the drag worklet; confirm + prompt.
          raiseChangeNotice({
            bookingId: input.bookingId,
            guestName: input.previousTarget.guestName,
            previous: input.previousTarget,
            startMoved: notifyPlan.prompt,
            reassigned: input.practitionerId != null,
            lengthChanged: input.durationChanged,
            visitKey: null,
          });
        } catch (error) {
          if (snapshot) revertCalendarGridBookings(queryClient, snapshot);
          const message = error instanceof ApiError ? error.message : null;
          toast.error(
            // A roles refusal (View only: 403 DIARY_VIEW_ONLY) in the server's words.
            accessRefusalMessage(error) ??
            // R44-3: a booking on a paused calendar cannot change time or
            // length while it stays there, and the engine's "Staff not
            // available" does not say so.
            pausedColumnChangeRefusal(
              message,
              input.practitionerId ? null : pausedHomeNameOf(input.bookingId),
            ) ??
            // R35-3: a booking left on a calendar that stopped offering its
            // service refuses every drag with the engine's own words, which read
            // as the staff member's mistake. `practitionerId` is set only by a
            // cross-column drop, so its absence means the column is unchanged.
            explainModificationRefusal(message, { sameCalendar: !input.practitionerId }) ??
              message ??
              (input.durationChanged
                ? 'Could not change duration. Try again.'
                : 'Could not reschedule. Try another time.'),
          );
        } finally {
          removePending(input.bookingId);
        }
      })();
    },
    [anchor, rescheduleById, removePending, toast, raiseChangeNotice, queryClient, pausedHomeNameOf, setPendingActionIds],
  );

  // Shared commit for a drag MOVE — vertical (same column) or cross-column (with
  // practitioner reassign). Preserves the duration (pinning the validated end so
  // the server doesn't fall back to the wider catalogue default → false "Blocked
  // time"), captures the prior slot for Undo, and threads the source/target
  // practitioner when reassigning. Web parity: only movable, non-resource bookings.
  const commitTimeMove = useCallback(
    (
      bookingId: string,
      newTime: string,
      reassign?: { toPractitionerId: string; fromPractitionerId: string },
    ) => {
      const booking = findBookingOnAnchor(bookingId);
      if (!booking || !isMovableBooking(booking)) return;
      // Staff move bookings between any of their venue's calendars, as an admin does (web's rule
      // of 2026-09-17, replacing R16-1): no role gate here, and a partner's booking follows its link.
      // The calendar ids the PATCH names: a partner's column arrives as its
      // column key, and the server wants the raw calendar id behind it (web
      // `resolveLinkedGridPractitionerIdForPatch`); an own column's id is one.
      const toPractitionerId = reassign
        ? linkedColumnPractitionerIdForPatch(reassign.toPractitionerId)
        : undefined;
      const fromPractitionerId = reassign
        ? linkedColumnPractitionerIdForPatch(reassign.fromPractitionerId)
        : undefined;
      // A pure time-move to the SAME time is a no-op; a reassign to the same time
      // is still a real move (the practitioner changed).
      if (!reassign && newTime === booking.startTime.slice(0, 5)) return;

      const grouped = findVisitOnAnchor(bookingId);
      if (grouped) {
        const { groupBookingId, visit } = grouped;
        // One service of a visit moves alone (web #187): the request names
        // this row only, and its siblings stay where they are.
        const service = visit.services.find((s) => s.id === bookingId) ?? visit.services[0]!;
        commitVisitDrag({
          groupBookingId,
          bookingId,
          guestName: booking.guestName ?? 'booking',
          time: `${newTime}:00`,
          ...(toPractitionerId ? { practitionerId: toPractitionerId } : {}),
          previousTarget: {
            id: bookingId,
            guestName: booking.guestName ?? 'booking',
            date: anchor,
            time: service.startHm,
            durationMinutes: service.durationMinutes,
            ...(fromPractitionerId ? { practitionerId: fromPractitionerId } : {}),
            visit: visitEditTargetForService(visit, groupBookingId, bookingId),
          },
        });
        return;
      }

      const start = timeToMinutes(booking.startTime);
      const end = booking.endTime ? timeToMinutes(booking.endTime) : null;
      const duration = end != null && end > start ? end - start : null;
      const endTime =
        duration != null
          ? `${minutesToTime(timeToMinutes(`${newTime}:00`) + duration)}:00`
          : undefined;
      commitDrag({
        bookingId,
        time: `${newTime}:00`,
        ...(endTime ? { endTime } : {}),
        ...(toPractitionerId ? { practitionerId: toPractitionerId } : {}),
        previousTarget: {
          id: bookingId,
          guestName: booking.guestName ?? 'booking',
          date: anchor,
          time: booking.startTime,
          durationMinutes: duration,
          // So a cross-column move's Undo returns the booking to its source column.
          ...(fromPractitionerId ? { practitionerId: fromPractitionerId } : {}),
        },
        durationChanged: false,
      });
    },
    [
      findBookingOnAnchor,
      findVisitOnAnchor,
      anchor,
      commitDrag,
      commitVisitDrag,
    ],
  );

  const handleDragReschedule = useCallback(
    (bookingId: string, newTime: string) => commitTimeMove(bookingId, newTime),
    [commitTimeMove],
  );

  const handleDragResize = useCallback(
    (bookingId: string, newDurationMinutes: number) => {
      const booking = findBookingOnAnchor(bookingId);
      if (!booking) return;
      // Same movability gate as reschedule (web parity).
      if (!isMovableBooking(booking)) return;

      const grouped = findVisitOnAnchor(bookingId);
      if (grouped) {
        const { groupBookingId, visit } = grouped;
        // One service of a visit resizes alone (web #187): the bar's new height
        // is that service's new length, and its siblings keep theirs.
        const service = visit.services.find((s) => s.id === bookingId) ?? visit.services[0]!;
        if (newDurationMinutes === service.durationMinutes) return;
        commitVisitDrag({
          groupBookingId,
          bookingId,
          guestName: booking.guestName ?? 'booking',
          time: `${service.startHm}:00`,
          durationMinutes: newDurationMinutes,
          previousTarget: {
            id: bookingId,
            guestName: booking.guestName ?? 'booking',
            date: anchor,
            time: service.startHm,
            durationMinutes: service.durationMinutes,
            visit: visitEditTargetForService(visit, groupBookingId, bookingId),
          },
        });
        return;
      }

      const start = timeToMinutes(booking.startTime);
      const end = booking.endTime ? timeToMinutes(booking.endTime) : null;
      // New end = same start + the resized duration; the server derives the new
      // length from it and validates the true span.
      const endTime = `${minutesToTime(start + newDurationMinutes)}:00`;
      commitDrag({
        bookingId,
        time: `${booking.startTime.slice(0, 5)}:00`,
        endTime,
        previousTarget: {
          id: bookingId,
          guestName: booking.guestName ?? 'booking',
          date: anchor,
          time: booking.startTime,
          durationMinutes: end != null && end > start ? end - start : null,
        },
        durationChanged: true,
      });
    },
    [findBookingOnAnchor, findVisitOnAnchor, anchor, commitDrag, commitVisitDrag],
  );

  return { commitTimeMove, handleDragReschedule, handleDragResize };
}
