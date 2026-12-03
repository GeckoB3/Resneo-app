import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { invalidateAppointmentAvailability } from '@/lib/queries/invalidateAvailability';
import { bookingStatusPatchBody, type CancelScope, type CancelledBy } from '@/lib/booking/cancel-scope';
import { expectedVersionField } from '@/lib/booking/stale-booking';
import type { BookingModificationNotifyResult } from '@/lib/booking/modification-notify-result';
import type { VisitOverlap } from '@/lib/booking/visit-overlaps';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type { BookingDetail, BookingStatus } from '@/types/booking-detail';
import type { BookingsListResponse } from '@/types/booking-list';
import type { ProcessingTimeBlock } from '@/types/services-manage';

/**
 * Everything a write to one booking can have changed. Exported for the visit
 * endpoints (`useVisitMutations`), which write several bookings at once but need
 * exactly this fan-out — `queryKeys.bookings.all()` already covers every
 * booking's detail and the group-visit query, so one call answers for the whole
 * visit.
 */
export function invalidateBookingCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  accessToken: string | null,
  bookingId: string,
) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.all() });
  void queryClient.invalidateQueries({
    queryKey: queryKeys.bookings.detail(accessToken, bookingId),
  });
  void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.guests.all() });
  // Keep the calendar grid in sync after status/reschedule changes.
  void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() });
  // A partner's booking, edited through the same routes from an editable
  // linked column (web `linkedColumnUsesNativeGrid`), is drawn from the linked
  // feed; refresh it too so the diary and the partner's card agree.
  void queryClient.invalidateQueries({ queryKey: queryKeys.linkedCalendar.all() });
  // A booking can be surfaced via the schedule feed (class/event/resource rosters)
  // or originate from a waitlist offer — refresh those so a status change made from
  // the detail sheet doesn't leave a stale roster/waitlist row during a polling gap.
  void queryClient.invalidateQueries({ queryKey: queryKeys.schedule.all() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.waitlist.all() });
  // A visit across businesses lists the other businesses' services read-only; a move of every
  // business's services (or a part cancelled) changes them, so they are read again too. Found
  // 2026-11-04 on the phone: after "Move every business's services together" the card kept the
  // partner's old time.
  void queryClient.invalidateQueries({ queryKey: ['visit-partner-lines'] });
  // The bell's Bookings tab lists cancellations and moves: one made from a row's booking shows
  // there on the way back.
  void queryClient.invalidateQueries({ queryKey: queryKeys.bookingActivity.all() });
  // Today's "Fees to charge" card: a charge, a waive or a status change can add a fee to it or
  // take one off.
  void queryClient.invalidateQueries({ queryKey: queryKeys.feesToCharge.all() });
  // Today's "waiting for payment" card: a link sent, a deposit paid, waived or kept, or a status
  // change moves a booking on or off it.
  void queryClient.invalidateQueries({ queryKey: queryKeys.depositsWaiting.all() });
  // A moved/resized/cancelled booking changes which slots are free.
  invalidateAppointmentAvailability(queryClient);
}

type StatusPatchContext = { previousBookings?: [QueryKey, unknown][] };

/**
 * Optimistically flip a booking's status everywhere it's cached — the detail
 * (sheet/pill) AND every bookings list/range query (the Bookings tab + day-list
 * rows) — so a swipe/confirm reflects instantly instead of waiting for the
 * onSettled refetch. Snapshots all touched bookings queries for rollback.
 */
async function optimisticStatusPatch(
  queryClient: ReturnType<typeof useQueryClient>,
  accessToken: string | null,
  bookingId: string,
  status: BookingStatus,
): Promise<StatusPatchContext> {
  if (!accessToken) return {};
  // Cancel only THIS booking's in-flight detail fetch so a late response can't
  // clobber the optimistic status. We deliberately do NOT cancel the broader
  // list/range queries — that would abort unrelated in-flight refetches; the
  // onSettled invalidate reconciles any list still loading.
  await queryClient.cancelQueries({
    queryKey: queryKeys.bookings.detail(accessToken, bookingId),
  });
  const previousBookings = queryClient.getQueriesData({ queryKey: queryKeys.bookings.all() });
  // Detail (single enriched object).
  const detailKey = queryKeys.bookings.detail(accessToken, bookingId);
  const previousDetail = queryClient.getQueryData<BookingDetail>(detailKey);
  if (previousDetail) {
    queryClient.setQueryData<BookingDetail>(detailKey, { ...previousDetail, status });
  }
  // List + range responses ({ bookings: BookingListRow[] }). The same filter also
  // matches the detail/summary queries, whose data has no `bookings` array — the
  // shape guard below skips them.
  queryClient.setQueriesData<BookingsListResponse>(
    { queryKey: queryKeys.bookings.all() },
    (old) => {
      if (!old || !Array.isArray(old.bookings)) return old;
      let changed = false;
      const bookings = old.bookings.map((row) => {
        if (row.id === bookingId && row.status !== status) {
          changed = true;
          return { ...row, status };
        }
        return row;
      });
      return changed ? { ...old, bookings } : old;
    },
  );
  return { previousBookings };
}

/** Restore every booking query snapshotted by optimisticStatusPatch (rollback on error). */
function rollbackStatusPatch(
  queryClient: ReturnType<typeof useQueryClient>,
  context: StatusPatchContext | undefined,
) {
  context?.previousBookings?.forEach(([key, data]) => {
    queryClient.setQueryData(key, data);
  });
}

function rollbackDetail(
  queryClient: ReturnType<typeof useQueryClient>,
  accessToken: string | null,
  bookingId: string,
  context: { previous?: BookingDetail } | undefined,
) {
  if (accessToken && context?.previous) {
    queryClient.setQueryData(queryKeys.bookings.detail(accessToken, bookingId), context.previous);
  }
}

/**
 * Seed the PATCH response into the cached detail. The bookings/[id] route returns
 * a bare booking row (no nested guest/events/communications/addons), so we MERGE
 * it onto the existing enriched detail instead of replacing — otherwise the sheet
 * flashes an empty guest header / dropped timeline until the onSettled refetch
 * lands. Keys absent from the bare row (the nested objects) are preserved.
 */
function seedDetailFromRow(
  queryClient: ReturnType<typeof useQueryClient>,
  accessToken: string | null,
  bookingId: string,
  data: BookingDetail,
) {
  if (!accessToken) return;
  queryClient.setQueryData<BookingDetail>(
    queryKeys.bookings.detail(accessToken, bookingId),
    (prev) => (prev ? { ...prev, ...data } : data),
  );
}

/**
 * A status change, optionally carrying the unpaid-promotion acknowledgement.
 *
 * The bare `BookingStatus` form is the normal call. The object form adds
 * `accept_unpaid`, which is the ONLY way past the server's `DEPOSIT_UNPAID` 409
 * when promoting a `Pending` booking whose deposit or card save is still owed
 * (see `lib/booking/accept-unpaid.ts`). It is never sent speculatively — only
 * as the deliberate replay after staff answer the guard sheet.
 */
export type BookingStatusChange =
  | BookingStatus
  | { status: BookingStatus; accept_unpaid: true }
  /**
   * Cancel this ONE service of a visit (split-visit plan G17): the rest of the
   * visit stays. And/or say who cancelled, when "Who cancelled?" was asked
   * (web R1125-F4). See `lib/booking/cancel-scope.ts`.
   */
  | {
      status: 'Cancelled';
      cancel_scope?: 'service';
      cancelled_by?: CancelledBy;
      /** Hold the client's message while the sheet offers Undo (DD-3, `lib/booking/status-undo.ts`). */
      defer_cancellation_guest_notification?: true;
    };

function statusChangeParts(input: BookingStatusChange): {
  status: BookingStatus;
  acceptUnpaid: boolean;
  cancelScope: CancelScope | null;
  cancelledBy: CancelledBy | null;
  deferNotification: boolean;
} {
  if (typeof input === 'string') {
    return { status: input, acceptUnpaid: false, cancelScope: null, cancelledBy: null, deferNotification: false };
  }
  return {
    status: input.status,
    acceptUnpaid: 'accept_unpaid' in input && input.accept_unpaid === true,
    cancelScope: 'cancel_scope' in input && input.cancel_scope === 'service' ? 'service' : null,
    cancelledBy: 'cancelled_by' in input && input.cancelled_by ? input.cancelled_by : null,
    deferNotification:
      'defer_cancellation_guest_notification' in input && input.defer_cancellation_guest_notification === true,
  };
}

/**
 * PATCH /api/venue/bookings/[id] — update booking status (Accept, Seated, etc.).
 * Optimistically updates the cached detail so the status pill + action toolbar
 * flip immediately, then reconciles with the server response.
 */
export function useUpdateBookingStatus(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: BookingStatusChange): Promise<BookingDetail> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<BookingDetail>(`/api/venue/bookings/${bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify(bookingStatusPatchBody(statusChangeParts(input))),
      });
    },
    onMutate: (input) =>
      optimisticStatusPatch(queryClient, accessToken, bookingId, statusChangeParts(input).status),
    onError: (_error, _status, context) => rollbackStatusPatch(queryClient, context),
    onSuccess: (data) => seedDetailFromRow(queryClient, accessToken, bookingId, data),
    onSettled: () => {
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}

/**
 * Cancel a booking via PATCH { status: 'Cancelled' }.
 * (DELETE on this route permanently removes an already-cancelled booking — not used for cancel.)
 */
export function useCancelBooking(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<BookingDetail> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<BookingDetail>(`/api/venue/bookings/${bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify({ status: 'Cancelled' }),
      });
    },
    onMutate: () => optimisticStatusPatch(queryClient, accessToken, bookingId, 'Cancelled'),
    onError: (_error, _vars, context) => rollbackStatusPatch(queryClient, context),
    onSuccess: (data) => seedDetailFromRow(queryClient, accessToken, bookingId, data),
    onSettled: () => {
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}

/**
 * PATCH /api/venue/bookings/[id] — move a booking to a new date/time (reschedule),
 * optionally resizing it (duration_minutes recomputes booking_end_time server-side).
 * The backend validates availability and returns an error on conflict.
 */
export function useRescheduleBooking(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      date: string;
      time: string;
      durationMinutes?: number;
      /**
       * New end "HH:mm:ss". Without an end or a duration the server gives an
       * appointment its service's catalogue length, dropping add-on and custom
       * minutes (the calendar drag sends one for the same reason).
       */
      endTime?: string;
      /**
       * The booking's `updated_at` when the sheet opened (web QA X-F2): the server refuses the
       * move with 412 `stale_booking` when someone changed the booking since.
       */
      expectedUpdatedAt?: string | null;
    }): Promise<BookingDetail> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<BookingDetail>(`/api/venue/bookings/${bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify({
          ...expectedVersionField(input.expectedUpdatedAt),
          booking_date: input.date,
          booking_time: input.time,
          // Staff picked this time deliberately via the stepper sheet, so allow
          // out-of-hours moves (otherwise the server 409s with no actionable
          // reason). Overlaps are left to 409 here so an accidental double-book on
          // a busy practitioner still surfaces "slot taken".
          allow_outside_hours: true,
          // Breaks are a separate server gate that `allow_outside_hours` has
          // never relaxed, so a deliberate staff placement over one needs this
          // too or it 409s with no actionable reason (R17-3).
          allow_during_breaks: true,
          ...(input.durationMinutes !== undefined
            ? { duration_minutes: input.durationMinutes }
            : input.endTime
              ? { booking_end_time: input.endTime }
              : {}),
        }),
      });
    },
    onSuccess: (data) => {
      seedDetailFromRow(queryClient, accessToken, bookingId, data);
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}

/**
 * PATCH /api/venue/bookings/[id] with `{ target_class_instance_id }`: move a
 * class booking to another session of the same class (web
 * `StaffClassModifyInstancePicker`). A date/time PATCH is refused for a class
 * ("Pick another session of this class…"), which is what the app's Reschedule
 * used to send.
 */
export function useMoveClassBooking(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      input: string | { targetClassInstanceId: string; expectedUpdatedAt?: string | null },
    ): Promise<BookingDetail> => {
      if (!accessToken) throw new Error('Missing access token');
      // A bare id is the older call shape; the object adds the version the sheet opened on (X-F2).
      const target = typeof input === 'string' ? { targetClassInstanceId: input } : input;
      return apiFetch<BookingDetail>(`/api/venue/bookings/${bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify({
          target_class_instance_id: target.targetClassInstanceId,
          ...expectedVersionField('expectedUpdatedAt' in target ? target.expectedUpdatedAt : null),
        }),
      });
    },
    onSuccess: (data) => {
      seedDetailFromRow(queryClient, accessToken, bookingId, data);
      invalidateBookingCaches(queryClient, accessToken, bookingId);
      void queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all() });
    },
  });
}

/**
 * PATCH /api/venue/bookings/[id] with `{ booking_date, booking_time,
 * duration_minutes }`: move or resize a resource booking (web
 * `StaffResourceBookingModifyForm`). The server re-checks the slot and answers
 * 409 "This resource slot is no longer available" when it has gone.
 */
export function useMoveResourceBooking(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      date: string;
      time: string;
      durationMinutes: number;
      /** The booking's version when the sheet opened (web QA X-F2). */
      expectedUpdatedAt?: string | null;
    }): Promise<BookingDetail> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<BookingDetail>(`/api/venue/bookings/${bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify({
          booking_date: input.date,
          booking_time: `${input.time.slice(0, 5)}:00`,
          duration_minutes: input.durationMinutes,
          ...expectedVersionField(input.expectedUpdatedAt),
        }),
      });
    },
    onSuccess: (data) => {
      seedDetailFromRow(queryClient, accessToken, bookingId, data);
      invalidateBookingCaches(queryClient, accessToken, bookingId);
      void queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all() });
    },
  });
}

/**
 * PATCH /api/venue/bookings/[id] — reschedule (and optionally reassign the
 * practitioner) where the booking id is part of the mutation input. Used by
 * drag-to-reschedule on the calendar grid AND by the multi-calendar "move to
 * practitioner" chooser, where the target booking changes per action (a
 * fixed-id hook would close over a stale id).
 *
 * `practitionerId` reassigns the booking to a different calendar/practitioner.
 * The web PATCH route accepts `practitioner_id` standalone: `booking_date` /
 * `booking_time` fall back to the booking's current values server-side when a
 * reassign omits them, and the server routes the id to `calendar_id` or
 * `practitioner_id` based on the booking's anchor — so the app just sends the
 * column id. The server re-validates the slot on the TARGET practitioner and
 * 409s on a hard conflict, which the caller surfaces; the grid is only mutated
 * via the success invalidation, so a failed move leaves it untouched.
 */
export function useRescheduleBookingById() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      bookingId: string;
      date: string;
      time: string;
      /** New end "HH:mm:ss" — pins the validated span to the booking's REAL bar. */
      endTime?: string;
      durationMinutes?: number;
      /** Defer the server's guest "booking changed" email so the app can prompt. */
      deferGuestNotification?: boolean;
      /**
       * Tell the server not to send that email at all. Used where the change is
       * not one the guest needs to hear about: a drag-RESIZE keeps the start,
       * and a revert puts back what was there.
       *
       * The server treats this and `deferGuestNotification` identically (both
       * suppress the immediate send). Sending the one that matches the intent is
       * for the reader's benefit: `defer` promises a follow-up prompt, `skip`
       * says there will not be one.
       */
      skipGuestNotification?: boolean;
      /** New practitioner/calendar id — reassigns the booking when set. */
      practitionerId?: string;
    }): Promise<BookingDetail> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<BookingDetail>(`/api/venue/bookings/${input.bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify({
          booking_date: input.date,
          booking_time: input.time,
          // Out-of-hours is an explicit staff choice in both paths, so honour it.
          // Breaks are a distinct gate and need saying separately (R17-3).
          allow_outside_hours: true,
          allow_during_breaks: true,
          // Manual overlap is only auto-allowed on the DRAG path, which already
          // refuses hard overlaps client-side before committing. A reassign
          // (practitionerId set) has NO pre-flight conflict check, so we must let
          // the server 409 on a clash — otherwise moving onto an occupied slot
          // would silently double-book and the "slot may be taken" error wouldn't fire.
          allow_manual_overlap: input.practitionerId === undefined,
          // Send the booking's real end so the server validates the TRUE span.
          // Without it the server recomputes the end from the catalogue-default
          // duration (wider than the bar), which false-triggers a "Blocked time"
          // 409 on a move that's visually clear of a calendar block.
          ...(input.endTime
            ? { booking_end_time: input.endTime }
            : input.durationMinutes !== undefined
              ? { duration_minutes: input.durationMinutes }
              : {}),
          // The app surfaces a Notify/Skip prompt after the move, so stop the
          // server emailing the guest automatically on every drag.
          ...(input.deferGuestNotification
            ? { defer_modification_guest_notification: true }
            : {}),
          ...(input.skipGuestNotification
            ? { skip_booking_modification_guest_notification: true }
            : {}),
          ...(input.practitionerId !== undefined
            ? { practitioner_id: input.practitionerId }
            : {}),
        }),
      });
    },
    onSuccess: (data, input) => {
      seedDetailFromRow(queryClient, accessToken, input.bookingId, data);
      invalidateBookingCaches(queryClient, accessToken, input.bookingId);
    },
  });
}

/**
 * Full appointment modification — change service, staff, slot and duration in
 * one PATCH (web StaffAppointmentModifyForm parity). Exactly one of
 * `appointment_service_id` / `service_item_id` must be set, matching which
 * anchor the booking row uses.
 */
export interface ModifyAppointmentInput {
  booking_date: string;
  /** HH:mm:ss */
  booking_time: string;
  /**
   * The booking's `updated_at` when the sheet opened (web QA X-F2). The server refuses the save
   * with 412 `stale_booking` when someone changed the booking since; an older server ignores it.
   */
  expected_updated_at?: string;
  /**
   * Target calendar — **send only on a real reassign** (R16-1).
   *
   * Its mere PRESENCE is what arms the server's managed-calendar gate: web's C8
   * fix refuses an own-venue non-admin whose account is not assigned to this
   * calendar, and it does so inside `if (body.practitioner_id && isAppointment)`
   * without first asking whether the value actually changed. Re-asserting the
   * booking's existing calendar therefore turned every edit of a colleague's
   * booking — a time change, a service swap — into a 403 for non-admin staff.
   *
   * Omitting it is behaviour-identical for an unchanged calendar: the route
   * resolves the slot against `booking.practitioner_id ?? booking.calendar_id`
   * (`venue/bookings/[id]/route.ts:2311`) and only writes the calendar column
   * inside that same block, so there is nothing to preserve by sending it.
   */
  practitioner_id?: string;
  appointment_service_id?: string;
  service_item_id?: string;
  duration_minutes: number;
  service_variant_id?: string | null;
  /**
   * Full desired add-on set (REPLACE semantics — send every add-on the booking
   * should end up with, not a delta). Matches the create-booking payload key
   * (`addons: [{ addon_id }]`).
   *
   * The web PATCH /api/venue/bookings/[id] route consumes `addons` on appointment
   * modify: it validates them against the service's groups, rewrites the
   * booking_addons snapshots, and refreshes addons_total_*. The client also folds
   * add-on minutes into `duration_minutes` so the wall-clock end time is correct.
   */
  addons?: { addon_id: string }[];
  /**
   * The booking's processing gaps, already fitted to `duration_minutes`.
   *
   * The server validates the booking's STORED snapshot against the requested
   * duration when this key is absent, so shortening an appointment below its
   * last gap's end is rejected outright ("Processing blocks must lie within the
   * service duration"). Sending the fitted set makes the validator judge what
   * will actually be persisted. Omit the key to leave the stored snapshot
   * alone — never send `[]` for a booking whose blocks were not loaded, which
   * would clear real processing time.
   */
  processing_time_blocks?: ProcessingTimeBlock[];
  /**
   * Hold back the server's "your booking changed" guest email so the app can
   * prompt (Notify / Don't notify / Undo) — same deferral the drag-reschedule
   * path uses. The server only sends that email when the booking START moved,
   * so this is only meaningful on a date/time change.
   */
  defer_modification_guest_notification?: boolean;
  /**
   * Suppress that email outright. Used by Undo: restoring the original slot is
   * not a change to tell the guest about, and no prompt follows to decide
   * otherwise. Equivalent to `defer` at the server; the difference is intent.
   */
  skip_booking_modification_guest_notification?: boolean;
}

/** PATCH /api/venue/bookings/[id] — full appointment modify. */
export function useModifyAppointment(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: ModifyAppointmentInput): Promise<BookingDetail> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<BookingDetail>(`/api/venue/bookings/${bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },
    onSuccess: (data) => {
      seedDetailFromRow(queryClient, accessToken, bookingId, data);
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}

export interface ValidateAppointmentModificationInput {
  booking_date: string;
  /** HH:mm */
  booking_time: string;
  /**
   * The calendar the change would land on — the booking's own when nothing has
   * moved. REQUIRED here, unlike on the PATCH: the route's schema types it
   * `z.string().uuid()` and answers 400 "Invalid request" without it, so every
   * dry run was rejected and the sheet's live availability check never ran. The
   * PATCH still sends it only on a real reassign, because THERE its presence
   * arms the managed-calendar gate (R16-1). A non-admin dry-running a
   * colleague's booking gets a 403, which the sheet reads as "unknown".
   */
  practitioner_id: string;
  appointment_service_id?: string | null;
  service_item_id?: string | null;
  duration_minutes?: number | null;
  service_variant_id?: string | null;
  /**
   * The same fitted blocks the save will send, so this dry run judges exactly
   * what the PATCH will persist. Omitted → the server falls back to the
   * booking's stored snapshot.
   */
  processing_time_blocks?: ProcessingTimeBlock[];
  /**
   * Judge the time with the hours override the save will send, so the check
   * and the save agree; the answer then says whether the override was needed
   * (`outside_hours`, web #186).
   */
  allow_outside_hours?: boolean;
}

export type ValidateAppointmentModificationResult =
  | {
      ok: true;
      /**
       * The hours override is what let this through (web #186): the time sits
       * outside the calendar's working or opening hours, a service's own
       * availability window, or on a venue closure. Reported, not refused; the
       * Modify sheet shows a note.
       */
      outside_hours?: boolean;
      /**
       * The other businesses' services of a visit across businesses this time would overlap, so the
       * client would be in two places (web 2026-11-05). Reported, not refused; the sheet warns.
       * Absent from older servers.
       */
      visit_overlaps?: VisitOverlap[];
    }
  | { ok: false; error?: string };

/**
 * POST /api/venue/bookings/[id]/validate-appointment-modification — dry-run
 * slot check for the modify sheet (same engine as the PATCH validation).
 */
export function useValidateAppointmentModification(bookingId: string) {
  const accessToken = useAccessToken();

  return useMutation({
    mutationFn: async (
      input: ValidateAppointmentModificationInput,
    ): Promise<ValidateAppointmentModificationResult> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<ValidateAppointmentModificationResult>(
        `/api/venue/bookings/${bookingId}/validate-appointment-modification`,
        { accessToken, method: 'POST', body: JSON.stringify(input) },
      );
    },
  });
}

export type GuestMessageChannel = 'email' | 'sms' | 'both';

export interface SendBookingMessageResult {
  success: boolean;
  errors?: string[];
}

/**
 * POST /api/venue/bookings/[id]/message — send a custom message to the guest.
 * Invalidates the detail so the new communication shows on the timeline.
 */
export function useSendBookingMessage(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      message: string;
      channel: GuestMessageChannel;
    }): Promise<SendBookingMessageResult> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<SendBookingMessageResult>(`/api/venue/bookings/${bookingId}/message`, {
        accessToken,
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    onSuccess: () => {
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}

/**
 * POST /api/venue/bookings/[id]/resend-confirmation — re-send the booking
 * confirmation email/SMS (requires the guest to have an email on file).
 */
export function useResendConfirmation(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<{ success: boolean }> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<{ success: boolean }>(
        `/api/venue/bookings/${bookingId}/resend-confirmation`,
        { accessToken, method: 'POST' },
      );
    },
    onSuccess: () => {
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}

/**
 * POST /api/venue/bookings/[id]/guest-modification-notify — send the DEFERRED
 * "your booking changed" notification to the guest. Used after a drag-reschedule
 * (which defers the auto-notification) when the user taps "Notify".
 */
export function useNotifyBookingModification() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      input: { bookingId: string },
    ): Promise<BookingModificationNotifyResult & { ok?: boolean }> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      // The 200 carries what actually went out (`emailSent` / `smsSent`) or why
      // nothing did (`skipped`, `skippedReason`) — see the result helper.
      return apiFetch<BookingModificationNotifyResult & { ok?: boolean }>(
        `/api/venue/bookings/${input.bookingId}/guest-modification-notify`,
        { accessToken, method: 'POST' },
      );
    },
    onSuccess: (_data, input) => {
      invalidateBookingCaches(queryClient, accessToken, input.bookingId);
    },
  });
}

export type DepositAction =
  | 'send_payment_link'
  | 'waive'
  | 'record_cash'
  | 'refund'
  // Card-hold deposits (§9.2): admin-only charge of the saved card's no-show
  // fee (`amount_pence` clamps to the consented fee), and release of a hold
  // kept by a late cancellation. On hold bookings the server also swaps the
  // comms for `send_payment_link` (card request) and releases on `waive`.
  | 'charge_no_show_fee'
  | 'release_hold'
  // A deposit paid in cash on a cancelled booking (web QA PAY-A-F17): handed back, or kept.
  | 'refund_cash'
  | 'keep_deposit';

/**
 * POST /api/venue/bookings/[id]/deposit — deposit actions: send a payment link,
 * waive, record a cash payment, refund, or the card-hold actions (charge the
 * no-show fee / release a kept hold). Invalidates the booking on success.
 */
export function useBookingDeposit(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      action: DepositAction;
      amount_pence?: number;
    }): Promise<{ success: boolean; deposit_cancel_at?: string | null }> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      // `send_payment_link` on a Pending booking also answers its new deadline (`deposit_cancel_at`,
      // web deposit-handling plan DH2); older servers answer `{ success }` alone.
      return apiFetch<{ success: boolean; deposit_cancel_at?: string | null }>(`/api/venue/bookings/${bookingId}/deposit`, {
        accessToken,
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    onSuccess: () => {
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}

/**
 * POST /api/venue/bookings/[id]/deposit `send_payment_link`, with the booking id
 * in the mutation input so one instance serves whichever booking tripped the
 * unpaid-promotion guard (a fixed-id hook would close over a stale id).
 *
 * The server serves payment links for `Booked`/`Confirmed` bookings that still
 * owe their deposit, so this works as the recovery path after an accept-unpaid
 * too, not only while the booking is `Pending`.
 */
export function useSendDepositPaymentLinkById() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { bookingId: string }): Promise<{ success: boolean }> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<{ success: boolean }>(`/api/venue/bookings/${input.bookingId}/deposit`, {
        accessToken,
        method: 'POST',
        body: JSON.stringify({ action: 'send_payment_link' }),
      });
    },
    onSuccess: (_data, input) => {
      invalidateBookingCaches(queryClient, accessToken, input.bookingId);
    },
  });
}

/**
 * "Keep without deposit" (web deposit-handling plan DH4, 26 Nov 2026): a staff booking waiting
 * (Pending) for its deposit is kept booked even if the deposit is never paid. The accept-unpaid
 * path, PATCH /api/venue/bookings/[id] `{ status: 'Booked', accept_unpaid: true }`, offered as a
 * button: the server clears `deposit_cancel_at` and sends the client a confirmation that says the
 * deposit is still due, with the payment link. The booking id rides the input, so one instance
 * serves every row of the Today card.
 */
export function useKeepWithoutDeposit() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { bookingId: string }): Promise<BookingDetail> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<BookingDetail>(`/api/venue/bookings/${input.bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify({ status: 'Booked', accept_unpaid: true }),
      });
    },
    onSettled: (_data, _error, input) => {
      invalidateBookingCaches(queryClient, accessToken, input.bookingId);
    },
  });
}

/**
 * PATCH /api/venue/bookings/[id] — staff attendance confirmation and
 * guest-arrived toggles (mirrors the web's attendance pills).
 */
export function useSetBookingAttendance(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      staff_attendance_confirmed?: boolean;
      client_arrived?: boolean;
      /**
       * Confirming attendance on a `Pending` booking promotes it to `Confirmed`,
       * so the server runs the same unpaid guard as the status branch. Sent only
       * as the replay after staff answer the guard sheet.
       */
      accept_unpaid?: true;
    }): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>(`/api/venue/bookings/${bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },
    // Optimistically flip the arrived / staff-confirmed timestamps so the detail
    // pills toggle instantly; the onSettled refetch replaces the sentinel time
    // with the server's real one.
    onMutate: async (input) => {
      if (!accessToken) return {};
      const key = queryKeys.bookings.detail(accessToken, bookingId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<BookingDetail>(key);
      if (previous) {
        const now = new Date().toISOString();
        queryClient.setQueryData<BookingDetail>(key, {
          ...previous,
          ...(input.client_arrived !== undefined
            ? { client_arrived_at: input.client_arrived ? now : null }
            : {}),
          ...(input.staff_attendance_confirmed !== undefined
            ? { staff_attendance_confirmed_at: input.staff_attendance_confirmed ? now : null }
            : {}),
        });
      }
      return { previous };
    },
    onError: (_error, _input, context) =>
      rollbackDetail(queryClient, accessToken, bookingId, context),
    onSettled: () => {
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}

/** Editable guest-contact + notes fields on PATCH /api/venue/bookings/[id]. */
export interface UpdateBookingDetailsInput {
  guest_first_name?: string | null;
  guest_last_name?: string | null;
  guest_phone?: string | null;
  guest_email?: string | null;
  special_requests?: string | null;
  dietary_notes?: string | null;
  internal_notes?: string | null;
  occasion?: string | null;
}

/**
 * PATCH /api/venue/bookings/[id] — edit guest contact details and booking notes.
 * The route returns the raw booking row (not the enriched detail), so we
 * invalidate to refetch the full detail rather than seeding the cache.
 */
export function useUpdateBookingDetails(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: UpdateBookingDetailsInput): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>(`/api/venue/bookings/${bookingId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },
    onSuccess: () => {
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}

/**
 * DELETE /api/venue/bookings/[id] — permanently remove a cancelled booking.
 */
export function useDeleteBooking(bookingId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<{ success: boolean }> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<{ success: boolean }>(`/api/venue/bookings/${bookingId}`, {
        accessToken,
        method: 'DELETE',
      });
    },
    onSuccess: () => {
      if (accessToken) {
        queryClient.removeQueries({
          queryKey: queryKeys.bookings.detail(accessToken, bookingId),
        });
      }
      invalidateBookingCaches(queryClient, accessToken, bookingId);
    },
  });
}
