import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import type { BusinessOffer } from '@/lib/calendar/hours-offer';
import { extendOpeningHours, openingBlockWrites } from '@/lib/calendar/hours-offer-dated';
import type { AvailabilityBlock } from '@/lib/queries/useAvailabilityBlocks';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type { OpeningHours } from '@/types/venue';

/** The business's own closures and special days, read now rather than from what a screen loaded earlier. */
export async function loadBusinessBlocks(accessToken: string): Promise<AvailabilityBlock[]> {
  const body = await apiFetch<{ blocks?: AvailabilityBlock[] }>('/api/venue/availability-blocks', { accessToken });
  return (body.blocks ?? []).filter((b) => b.service_id == null);
}

/**
 * Longer business hours, after a calendar was opened past them (UX audit AS-4; the web's
 * `openBusinessWeekly` and `openBusinessOnDates`). The stored hours are read again first and only
 * added to, so a change made on another screen in the meantime is kept.
 *
 * On particular dates, bookings already outside the business's hours are acknowledged: the day only
 * gets longer, so this change strands nobody.
 */
export function useOpenBusinessForLonger() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ offer, on }: { offer: BusinessOffer; on: 'week' | 'dates' }): Promise<void> => {
      if (!accessToken) throw new Error('Missing access token');
      const send = (path: string, method: 'POST' | 'PATCH', body: unknown) =>
        apiFetch<unknown>(path, { accessToken, method, body: JSON.stringify(body) });

      if (on === 'week') {
        const { opening_hours } = await apiFetch<{ opening_hours: OpeningHours | null }>('/api/venue/opening-hours', { accessToken });
        await send('/api/venue/opening-hours', 'PATCH', extendOpeningHours(opening_hours, offer.days));
        return;
      }
      const url = '/api/venue/availability-blocks?acknowledge_affected_bookings=true';
      for (const { id, ...write } of openingBlockWrites(await loadBusinessBlocks(accessToken), offer.days)) {
        if (id) await send(url, 'PATCH', { id, override_periods: write.override_periods });
        else await send(url, 'POST', { block_type: 'amended_hours', service_id: null, reason: null, ...write });
      }
    },
    onSettled: () => {
      // The business's hours and its special days both live under the venue's key.
      void queryClient.invalidateQueries({ queryKey: queryKeys.venue.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() });
    },
  });
}
