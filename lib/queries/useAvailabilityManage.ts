import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import {
  parseCalendarUpcomingBookings,
  type CalendarUpcomingBookings,
} from '@/lib/venue/calendar-upcoming-bookings';
import type {
  LeaveType,
  PatchPractitionerInput,
  PractitionerBlocksResponse,
  PractitionerLeaveResponse,
  UpdateBlockInput,
  UpdateLeaveInput,
} from '@/types/availability-manage';
import type { LeaveClashFields } from '@/lib/availability/leave-clashes';

function invalidateAvailability(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.availabilityManage.all() });
  // Blocks/leave change which calendar slots are free.
  void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all() });
}

function invalidatePractitioners(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.practitioners.all() });
  // Working hours changes also affect slot availability.
  void queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() });
}

/** GET /api/venue/practitioner-calendar-blocks?from=&to= (Bearer). */
export function useCalendarBlocks(
  from: string,
  to: string,
  practitionerId?: string | null,
) {
  const accessToken = useAccessToken();
  const enabled = isBackendConfigured() && accessToken !== null;

  return useQuery({
    queryKey: [
      ...queryKeys.availabilityManage.blocks(accessToken, from, to),
      practitionerId ?? null,
    ],
    enabled,
    queryFn: async (): Promise<PractitionerBlocksResponse> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      const params = new URLSearchParams({ from, to });
      if (practitionerId) params.set('practitioner_id', practitionerId);
      return apiFetch<PractitionerBlocksResponse>(
        `/api/venue/practitioner-calendar-blocks?${params}`,
        { accessToken },
      );
    },
  });
}

/** POST /api/venue/practitioner-calendar-blocks — block out time for a practitioner. */
export function useCreateBlock() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      practitioner_id: string;
      block_date: string;
      start_time: string;
      end_time: string;
      reason?: string;
    }): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>('/api/venue/practitioner-calendar-blocks', {
        accessToken,
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    onSuccess: () => invalidateAvailability(queryClient),
  });
}

/** PATCH /api/venue/practitioner-calendar-blocks/[id] — edit an existing block. */
export function useUpdateBlock() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ blockId, ...patch }: UpdateBlockInput): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>(`/api/venue/practitioner-calendar-blocks/${blockId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    },
    onSuccess: () => invalidateAvailability(queryClient),
  });
}

/** DELETE /api/venue/practitioner-calendar-blocks/[id]. */
export function useDeleteBlock() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (blockId: string): Promise<{ ok: boolean }> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<{ ok: boolean }>(`/api/venue/practitioner-calendar-blocks/${blockId}`, {
        accessToken,
        method: 'DELETE',
      });
    },
    onSuccess: () => invalidateAvailability(queryClient),
  });
}

/** GET /api/venue/practitioner-leave?from=&to= (Bearer). */
export function usePractitionerLeave(
  from: string,
  to: string,
  practitionerId?: string | null,
) {
  const accessToken = useAccessToken();
  const enabled = isBackendConfigured() && accessToken !== null;

  return useQuery({
    queryKey: [
      ...queryKeys.availabilityManage.leave(accessToken, from, to),
      practitionerId ?? null,
    ],
    enabled,
    queryFn: async (): Promise<PractitionerLeaveResponse> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      const params = new URLSearchParams({ from, to });
      if (practitionerId) params.set('practitioner_id', practitionerId);
      return apiFetch<PractitionerLeaveResponse>(
        `/api/venue/practitioner-leave?${params}`,
        { accessToken },
      );
    },
  });
}

/**
 * What the leave create answers. `warning` (CLS-3) names the class sessions the calendar
 * teaches in that time: advisory only, the leave is saved and the classes stay on sale.
 */
export type CreateLeaveResult = {
  created: number;
  ids?: string[];
  class_sessions_affected?: { instance_id: string; class_name: string; date: string; start_time: string }[];
  warning?: string | null;
} & LeaveClashFields;

/** PATCH /api/venue/practitioner-leave: the saved row, and the appointments still in that time (DD-19). */
export type UpdateLeaveResult = Record<string, unknown> & LeaveClashFields;

/** POST /api/venue/practitioner-leave — create a leave period (full-day or partial). */
export function useCreateLeave() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      practitioner_id?: string;
      apply_to_all_active?: boolean;
      start_date: string;
      end_date: string;
      leave_type: LeaveType;
      notes?: string;
      unavailable_start_time?: string | null;
      unavailable_end_time?: string | null;
      /** Save over the appointments in that time (DD-19); they stay where they are. */
      confirm_clashes?: true;
    }): Promise<CreateLeaveResult> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<CreateLeaveResult>('/api/venue/practitioner-leave', {
        accessToken,
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    onSuccess: () => invalidateAvailability(queryClient),
  });
}

/** PATCH /api/venue/practitioner-leave — edit an existing leave period. */
export function useUpdateLeave() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: UpdateLeaveInput & { confirm_clashes?: true }): Promise<UpdateLeaveResult> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<UpdateLeaveResult>('/api/venue/practitioner-leave', {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },
    onSuccess: () => invalidateAvailability(queryClient),
  });
}

/** DELETE /api/venue/practitioner-leave — body { id }. */
export function useDeleteLeave() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (leaveId: string): Promise<{ success: boolean }> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<{ success: boolean }>('/api/venue/practitioner-leave', {
        accessToken,
        method: 'DELETE',
        body: JSON.stringify({ id: leaveId }),
      });
    },
    onSuccess: () => invalidateAvailability(queryClient),
  });
}

/**
 * Input to {@link usePatchPractitioner}: the practitioner patch plus an optional
 * `acknowledge` flag. Narrowing a calendar's working hours can orphan upcoming
 * bookings; the route replies 409 `{ requires_confirmation, message }` unless the
 * caller re-runs with `acknowledge: true`, which threads
 * `?acknowledge_affected_bookings=true`.
 */
export type PatchPractitionerWithAck = PatchPractitionerInput & { acknowledge?: boolean };

/** PATCH /api/venue/practitioners — update working hours and/or breaks. */
export function usePatchPractitioner() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ acknowledge, id, ...patch }: PatchPractitionerWithAck): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      const path = acknowledge
        ? '/api/venue/practitioners?acknowledge_affected_bookings=true'
        : '/api/venue/practitioners';
      return apiFetch<unknown>(path, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify({ id, ...patch }),
      });
    },
    onSuccess: () => invalidatePractitioners(queryClient),
  });
}

/**
 * GET /api/venue/practitioners/upcoming-bookings?id= — who is still booked on
 * this calendar from today on (admin only, Bearer; web QA C-11, R44-2/R44-4).
 *
 * A mutation rather than a query on purpose: it is asked at the moment of a
 * press (pausing, or opening the remove sheet) and the answer must be the
 * server's at that moment, never a cached one. A body that is not the expected
 * shape throws, so the caller treats it as "could not check".
 */
export function useCalendarUpcomingBookingsCheck() {
  const accessToken = useAccessToken();

  return useMutation({
    mutationFn: async (calendarId: string): Promise<CalendarUpcomingBookings> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      const body = await apiFetch<unknown>(
        `/api/venue/practitioners/upcoming-bookings?id=${encodeURIComponent(calendarId)}`,
        { accessToken },
      );
      const upcoming = parseCalendarUpcomingBookings(body);
      if (!upcoming) {
        throw new Error('Unexpected response');
      }
      return upcoming;
    },
  });
}

/**
 * DELETE /api/venue/practitioners — remove a bookable-calendar column (admin
 * only, Bearer). Sends the id in the body, matching the web
 * `BookableCalendarsPanel` delete call. Linked staff are unassigned.
 *
 * Refused with 409 `code: "CALENDAR_HAS_UPCOMING_BOOKINGS"` while the calendar
 * has upcoming live bookings (web 2026-10-01); the body lists them, see
 * `calendarRemovalRefusal`. Other errors (e.g. the last-calendar guard)
 * surface as a structured `ApiError`.
 */
export function useDeletePractitioner() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (practitionerId: string): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>('/api/venue/practitioners', {
        accessToken,
        method: 'DELETE',
        body: JSON.stringify({ id: practitionerId }),
      });
    },
    onSuccess: () => invalidatePractitioners(queryClient),
  });
}
