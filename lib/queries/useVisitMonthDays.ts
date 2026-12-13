import { useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { keepDays } from '@/lib/booking/keep-days';
import { serialiseServiceChainParam, type ServiceChainSegmentParam } from '@/lib/booking/service-chain';
import { isBackendConfigured } from '@/lib/env';
import { keyScope, queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { chainAvailabilityKey, chainAvailabilityPath } from '@/lib/queries/useChainAvailability';
import type { AppointmentAvailabilityResponse } from '@/types/appointment-availability';

/**
 * A visit with a person per service: of the month's green days, the ones the day view really has a
 * time on (web PB-7, 13 Dec 2026). Each day is asked as the Time step asks it, and the answer is
 * kept under the Time step's own key, so opening a day shows its times at once. A day that could
 * not be asked stays green: the Time step says so if it has none.
 */
export function useVisitMonthDays({
  venueId,
  practitionerId,
  chain,
  dates,
  source = null,
  enabled = true,
}: {
  venueId: string | null | undefined;
  practitionerId: string | null | undefined;
  chain: readonly ServiceChainSegmentParam[] | null;
  /** The month's green days, today on. Null until the month has loaded. */
  dates: readonly string[] | null;
  source?: 'phone' | 'walk-in' | null;
  enabled?: boolean;
}) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const chainKey = chain ? serialiseServiceChainParam(chain) : '';
  const datesKey = dates ? dates.join(',') : null;
  return useQuery({
    queryKey: [
      ...queryKeys.appointments.availabilityAll(),
      'visit-month',
      keyScope(accessToken),
      venueId ?? null,
      practitionerId ?? null,
      chainKey,
      datesKey,
      source ?? null,
    ] as const,
    enabled:
      enabled &&
      isBackendConfigured() &&
      accessToken !== null &&
      Boolean(venueId && practitionerId && chain && chain.length > 0) &&
      dates !== null,
    queryFn: async (): Promise<string[]> => {
      if (!accessToken || !venueId || !practitionerId || !chain || !dates) return [...(dates ?? [])];
      return keepDays(dates, async (day) => {
        try {
          const data = await apiFetch<AppointmentAvailabilityResponse>(
            chainAvailabilityPath({ venueId, date: day, practitionerId, chain, source }),
            { accessToken },
          );
          queryClient.setQueryData(
            chainAvailabilityKey({ accessToken, venueId, date: day, practitionerId, chainKey, source }),
            data,
          );
          return (data.practitioners ?? []).some((p) => (p.slots ?? []).length > 0);
        } catch {
          return true;
        }
      });
    },
  });
}
