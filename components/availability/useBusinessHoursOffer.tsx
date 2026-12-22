import { useCallback, useState, type ReactNode } from 'react';

import { BusinessHoursOffer } from '@/components/availability/BusinessHoursOffer';
import { apiFetch } from '@/lib/api/client';
import type { HoursPeriod } from '@/lib/availability/calendar-amended-hours';
import type { BusinessOffer } from '@/lib/calendar/hours-offer';
import { datedBusinessOffer, weeklyBusinessOffer } from '@/lib/calendar/hours-offer-dated';
import type { WeeklyHours } from '@/lib/calendar/hours-offer-stored';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { loadBusinessBlocks } from '@/lib/queries/useOpenBusinessForLonger';
import type { Practitioner, PractitionersResponse } from '@/types/practitioner';
import type { OpeningHours } from '@/types/venue';

type Shown = { key: number; offer: BusinessOffer; on: 'week' | 'dates'; calendarName: string | null };

/**
 * After a calendar's hours were saved past the business's own (UX audit AS-4; the web's hook of the
 * same name): the offer to open the business for longer too, for a normal week or for particular
 * dates. The checks run after the save and never undo it: if one cannot load what it compares,
 * there is simply no offer.
 */
export function useBusinessHoursOffer({ canChange }: { canChange: boolean }): {
  offerCard: ReactNode;
  clearOffer: () => void;
  offerWeekly: (saved: {
    calendarId: string;
    calendarName: string;
    workingHours: WeeklyHours;
    openingHours: OpeningHours | null | undefined;
  }) => Promise<void>;
  offerDates: (saved: {
    /** Null: every calendar at once. */
    calendarId: string | null;
    calendarName: string | null;
    periods: readonly HoursPeriod[];
    from: string;
    to: string;
    openingHours: OpeningHours | null | undefined;
  }) => Promise<void>;
} {
  const accessToken = useAccessToken();
  const [shown, setShown] = useState<Shown | null>(null);
  const clearOffer = useCallback(() => setShown(null), []);

  // Only for "Clients could then book Sam for longer too": without it the offer still stands.
  const loadCalendars = useCallback(async (): Promise<Practitioner[]> => {
    try {
      return (await apiFetch<PractitionersResponse>('/api/venue/practitioners?roster=1', { accessToken: accessToken! })).practitioners ?? [];
    } catch {
      return [];
    }
  }, [accessToken]);

  const show = useCallback((offer: BusinessOffer | null, on: Shown['on'], calendarName: string | null) => {
    setShown(offer ? { key: Date.now(), offer, on, calendarName } : null);
  }, []);

  const offerWeekly = useCallback(
    async ({ calendarName, ...saved }: Parameters<ReturnType<typeof useBusinessHoursOffer>['offerWeekly']>[0]) => {
      if (!accessToken) return;
      show(weeklyBusinessOffer({ ...saved, calendars: await loadCalendars() }), 'week', calendarName);
    },
    [accessToken, loadCalendars, show],
  );

  const offerDates = useCallback(
    async ({ calendarId, calendarName, ...saved }: Parameters<ReturnType<typeof useBusinessHoursOffer>['offerDates']>[0]) => {
      if (!accessToken) return;
      try {
        const [calendars, blocks] = await Promise.all([loadCalendars(), loadBusinessBlocks(accessToken)]);
        const calendarIds = calendarId ? [calendarId] : calendars.map((c) => c.id);
        show(datedBusinessOffer({ ...saved, calendarIds, calendars, blocks }), 'dates', calendarName);
      } catch {
        show(null, 'dates', null);
      }
    },
    [accessToken, loadCalendars, show],
  );

  const offerCard = shown ? (
    <BusinessHoursOffer
      key={shown.key}
      offer={shown.offer}
      on={shown.on}
      calendarName={shown.calendarName}
      canChange={canChange}
      onDismiss={clearOffer}
    />
  ) : null;

  return { offerCard, clearOffer, offerWeekly, offerDates };
}
