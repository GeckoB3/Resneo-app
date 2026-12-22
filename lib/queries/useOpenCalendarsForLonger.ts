import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiFetch, ApiError } from '@/lib/api/client';
import type { CalendarOffer } from '@/lib/calendar/hours-offer';
import { amendedRuns } from '@/lib/calendar/hours-offer-dated';
import { extendWorkingHours } from '@/lib/calendar/hours-offer-stored';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type { PractitionersResponse } from '@/types/practitioner';

/** Which calendars were changed, and why any was not. */
export interface OpenCalendarsResult {
  saved: string[];
  failed: { id: string; name: string; message: string }[];
}

/** An offer after a special day is about dates ("2026-12-24"); after weekly hours, about weekdays ("4"). */
const onDates = (offer: CalendarOffer) => offer.days.some((d) => d.key.length > 1);

/**
 * Longer hours for the calendars a person ticked after opening the business for longer (AS-4, web
 * `openCalendarsWeekly` and `openCalendarsOnDates`): every week, or on the offered dates only. The stored hours are read again first and only added to, so a change
 * made on another screen in the meantime is kept.
 */
export function useOpenCalendarsForLonger() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (chosen: readonly CalendarOffer[]): Promise<OpenCalendarsResult> => {
      if (!accessToken) throw new Error('Missing access token');
      const roster = await apiFetch<PractitionersResponse>('/api/venue/practitioners?roster=1', { accessToken });
      const stored = new Map((roster.practitioners ?? []).map((c) => [c.id, c]));
      const result: OpenCalendarsResult = { saved: [], failed: [] };
      for (const offer of chosen) {
        const calendar = stored.get(offer.id);
        if (!calendar) {
          result.failed.push({ id: offer.id, name: offer.name, message: 'This calendar is no longer there.' });
          continue;
        }
        try {
          if (onDates(offer)) {
            for (const run of amendedRuns(calendar, offer.days)) {
              await apiFetch<unknown>('/api/venue/calendar-amended-hours', {
                accessToken,
                method: 'PUT',
                body: JSON.stringify({ practitioner_id: offer.id, ...run }),
              });
            }
          } else {
            await apiFetch<unknown>('/api/venue/practitioners', {
              accessToken,
              method: 'PATCH',
              body: JSON.stringify({ id: offer.id, working_hours: extendWorkingHours(calendar.working_hours, offer.days) }),
            });
          }
          result.saved.push(offer.id);
        } catch (e) {
          const message = e instanceof ApiError ? e.message : 'It could not be saved.';
          result.failed.push({ id: offer.id, name: offer.name, message });
        }
      }
      return result;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practitioners.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.availabilityManage.all() });
      // Longer hours open new times to book, on the diary and in the booking form.
      void queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() });
    },
  });
}
