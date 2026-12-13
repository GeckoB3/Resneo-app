import { useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { serialiseServiceChainParam, type ServiceChainSegmentParam } from '@/lib/booking/service-chain';
import { isBackendConfigured } from '@/lib/env';
import { keyScope, queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { ANY_AVAILABLE_PRACTITIONER_ID } from '@/types/appointment-catalog';
import type {
  AppointmentAvailabilityResponse,
  AppointmentSlot,
} from '@/types/appointment-availability';

/**
 * Day availability for a multi-service visit: the starts at which the WHOLE
 * chain fits back to back with one person (web 2026-09-02).
 *
 * This is `GET /api/booking/availability?services=[…]` — the public route,
 * which is where web put the chain; the staff route never gained it, and web's
 * own staff modal calls this one too. With `any_available=1` the server pools
 * only the people who offer every service, so unlike the single-service path
 * there is no client-side fan-out to merge. Slots come back labelled with the
 * FIRST service and carrying the visit's span as `duration_minutes`.
 *
 * `staff=1` says this is the staff form, as web's staff modal says it on every
 * slot fetch. Without it the route answers as it would a guest, and a visit
 * holding a "Staff bookings only" service showed no times on any day (web QA
 * B-10). The route checks the session before it believes the flag. Only the
 * staff booking wizard builds this path; the guest reschedule has its own.
 */
export function chainAvailabilityPath(params: {
  venueId: string;
  date: string;
  practitionerId: string;
  chain: readonly ServiceChainSegmentParam[];
  /** A new staff booking's source; `phone` holds the times to the guest's day rules (SCH-F15). */
  source?: 'phone' | 'walk-in' | null;
}): string {
  const search = new URLSearchParams({ venue_id: params.venueId, date: params.date });
  if (params.practitionerId === ANY_AVAILABLE_PRACTITIONER_ID) {
    search.set('any_available', '1');
  } else {
    search.set('practitioner_id', params.practitionerId);
  }
  search.set('services', serialiseServiceChainParam(params.chain));
  search.set('staff', '1');
  if (params.source) search.set('source', params.source);
  return `/api/booking/availability?${search.toString()}`;
}

/** The day view's cache key, shared with the month check that asks the same days (`useVisitMonthDays`). */
export function chainAvailabilityKey(p: {
  accessToken: string | null | undefined;
  venueId: string | null | undefined;
  date: string | null | undefined;
  practitionerId: string | null | undefined;
  chainKey: string;
  source?: 'phone' | 'walk-in' | null;
}) {
  return [
    ...queryKeys.appointments.availabilityAll(),
    'chain',
    keyScope(p.accessToken),
    p.venueId ?? null,
    p.date ?? null,
    p.practitionerId ?? null,
    p.chainKey,
    ...(p.source ? [p.source] : []),
  ] as const;
}

export function useChainAvailability({
  venueId,
  date,
  practitionerId,
  chain,
  source = null,
  enabled = true,
}: {
  venueId: string | null | undefined;
  date: string | null | undefined;
  /** A real practitioner id, or ANY_AVAILABLE_PRACTITIONER_ID to pool. */
  practitionerId: string | null | undefined;
  chain: readonly ServiceChainSegmentParam[];
  source?: 'phone' | 'walk-in' | null;
  enabled?: boolean;
}) {
  const accessToken = useAccessToken();
  const chainKey = serialiseServiceChainParam(chain);
  const queryEnabled =
    enabled &&
    isBackendConfigured() &&
    accessToken !== null &&
    Boolean(venueId && date && practitionerId) &&
    chain.length > 0;

  const query = useQuery({
    queryKey: chainAvailabilityKey({ accessToken, venueId, date, practitionerId, chainKey, source }),
    enabled: queryEnabled,
    queryFn: async (): Promise<AppointmentAvailabilityResponse> => {
      if (!accessToken || !venueId || !date || !practitionerId) {
        throw new Error('Missing chain availability parameters');
      }
      return apiFetch<AppointmentAvailabilityResponse>(
        chainAvailabilityPath({ venueId, date, practitionerId, chain, source }),
        { accessToken },
      );
    },
  });

  const slots: AppointmentSlot[] = (query.data?.practitioners ?? [])
    .flatMap((p) => p.slots)
    .sort(
      (a, b) =>
        a.start_time.localeCompare(b.start_time) ||
        a.practitioner_name.localeCompare(b.practitioner_name),
    );

  return { ...query, slots };
}
