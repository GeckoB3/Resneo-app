import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { ApiError, apiFetch } from '@/lib/api/client';
import {
  EMPTY_CLOSE_THE_DAY,
  normaliseCloseTheDay,
  planMarkComplete,
  withoutSale,
  withoutVisit,
  type CloseDayVisit,
  type CloseTheDayResponse,
} from '@/lib/close-the-day/close-the-day';
import { isBackendConfigured } from '@/lib/env';
import { invalidateCalendarQuickAction, useCalendarStatusAction } from '@/lib/queries/useCalendarQuickActions';
import { keyScope, queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/** The route the Today card reads (web Phase 1, DD-13). */
export const CLOSE_THE_DAY_PATH = '/api/venue/close-the-day';

/**
 * Under `dashboard`, so every booking change that refreshes Today (the booking sheet's, the
 * calendar bar's, a sale's) refreshes this card too.
 */
export function closeTheDayKeyRoot() {
  return [...queryKeys.dashboard.all(), 'closeTheDay'] as const;
}

export function closeTheDayKey(accessToken: string | null, date: string | null) {
  return [...closeTheDayKeyRoot(), keyScope(accessToken), date] as const;
}

/**
 * GET /api/venue/close-the-day (Bearer): the day's ended, unsettled visits, the seven days before,
 * and open sales from earlier days.
 *
 * A 404 is a web deploy older than the route: it reads as nothing to show, quietly. Any other
 * failure errors, and the card reads that as hidden too. Read again when the app comes back to the
 * front (the query client's focus manager) and every five minutes while Today is open, so the card
 * appears once the last appointment ends without a pull to refresh.
 */
export function useCloseTheDay(date: string | null = null, enabled = true, options?: { poll?: boolean }) {
  const accessToken = useAccessToken();
  return useQuery({
    queryKey: closeTheDayKey(accessToken, date),
    enabled: enabled && isBackendConfigured() && accessToken !== null,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    // The needs-attention badge (AP-6) reads the same cache without polling of its own: only Today
    // polls, so the app does not read the route every five minutes all day.
    refetchInterval: options?.poll === false ? false : 5 * 60_000,
    retry: false,
    queryFn: async (): Promise<CloseTheDayResponse> => {
      const path = date ? `${CLOSE_THE_DAY_PATH}?date=${encodeURIComponent(date)}` : CLOSE_THE_DAY_PATH;
      try {
        const body = await apiFetch<unknown>(path, { accessToken: accessToken! });
        return normaliseCloseTheDay(body);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return EMPTY_CLOSE_THE_DAY;
        throw error;
      }
    },
  });
}

/**
 * Mark complete stopped part-way. `partly` is true when some of its changes landed before one was
 * refused (a service started, or one of several completed), so the visit is no longer as it was.
 */
export class MarkCompleteError extends Error {
  constructor(
    readonly partly: boolean,
    readonly original: unknown,
  ) {
    super('Mark complete failed');
    this.name = 'MarkCompleteError';
  }
}

/** Take a settled visit (or a voided sale) out of every cached copy of the card at once. */
function updateCached(queryClient: QueryClient, update: (data: CloseTheDayResponse) => CloseTheDayResponse) {
  queryClient.setQueriesData<CloseTheDayResponse>({ queryKey: closeTheDayKeyRoot() }, (data) =>
    data ? update(data) : data,
  );
}

/**
 * The services of a visit with their own statuses, so Mark complete starts only those not started
 * and leaves a finished one alone. The same list the booking sheet's "Services in this visit"
 * reads. Null when it cannot be read: the visit's own status then stands for every service.
 */
async function readRowStatuses(
  accessToken: string,
  visit: CloseDayVisit,
): Promise<Map<string, string> | null> {
  if (visit.booking_ids.length < 2 || !visit.group_booking_id) return null;
  try {
    const params = new URLSearchParams({ group_booking_id: visit.group_booking_id });
    const response = await apiFetch<{ bookings?: { id?: unknown; status?: unknown }[] }>(
      `/api/venue/bookings/list?${params.toString()}`,
      { accessToken },
    );
    const map = new Map<string, string>();
    for (const row of response.bookings ?? []) {
      if (typeof row.id === 'string' && typeof row.status === 'string') map.set(row.id, row.status);
    }
    return map;
  } catch {
    return null;
  }
}

/**
 * The card's three visit outcomes and the open-sale refresh. Status changes go through the same
 * `PATCH /api/venue/bookings/{id}` mutation the calendar bar's Start, Complete and No-show use
 * (`useCalendarStatusAction`), with the same body the booking sheet sends, and reconcile the same
 * caches afterwards.
 */
export function useCloseTheDayActions() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const statusAction = useCalendarStatusAction();
  const { mutateAsync } = statusAction;

  const settled = useCallback(
    (bookingIds: readonly string[]) => {
      invalidateCalendarQuickAction(queryClient, accessToken, bookingIds);
      // Ready to pay lists ended visits that still owe; a settled one may leave it.
      void queryClient.invalidateQueries({ queryKey: queryKeys.pos.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.feesToCharge.all() });
    },
    [queryClient, accessToken],
  );

  /** Start then Complete each live service that needs it, one change at a time. */
  const markComplete = useCallback(
    async (visit: CloseDayVisit): Promise<void> => {
      if (!accessToken) throw new Error('Missing access token');
      let changed = 0;
      try {
        const rowStatuses = await readRowStatuses(accessToken, visit);
        try {
          for (const step of planMarkComplete(visit, rowStatuses)) {
            await mutateAsync({ bookingId: step.bookingId, status: step.status });
            changed += 1;
          }
        } catch (error) {
          throw new MarkCompleteError(changed > 0, error);
        }
        updateCached(queryClient, (data) => withoutVisit(data, visit.booking_id));
      } finally {
        settled(visit.booking_ids);
      }
    },
    [accessToken, mutateAsync, queryClient, settled],
  );

  /** No-show on the lead service: the server marks every live service of the visit. */
  const markNoShow = useCallback(
    async (visit: CloseDayVisit): Promise<void> => {
      try {
        await mutateAsync({ bookingId: visit.booking_id, status: 'No-Show' });
        updateCached(queryClient, (data) => withoutVisit(data, visit.booking_id));
      } finally {
        settled(visit.booking_ids);
      }
    },
    [mutateAsync, queryClient, settled],
  );

  /** After a sale was voided from the card. */
  const saleVoided = useCallback(
    (saleId: string) => {
      updateCached(queryClient, (data) => withoutSale(data, saleId));
      void queryClient.invalidateQueries({ queryKey: closeTheDayKeyRoot() });
    },
    [queryClient],
  );

  return { markComplete, markNoShow, saleVoided };
}
