import { useCallback, useState, type ReactNode } from 'react';

import { CalendarHoursOffer } from '@/components/availability/CalendarHoursOffer';
import { apiFetch } from '@/lib/api/client';
import type { CalendarOffer } from '@/lib/calendar/hours-offer';
import { datedCalendarOffers } from '@/lib/calendar/hours-offer-dated';
import { offerCalendars } from '@/lib/calendar/hours-offer-stored';
import type { VenueWideBlock } from '@/lib/calendar/venue-closures';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type { LeavePeriod } from '@/types/availability-manage';
import type { PractitionersResponse } from '@/types/practitioner';
import type { OpeningHours } from '@/types/venue';

type Saved = {
  openingHours: OpeningHours | null;
  blocksBefore: readonly VenueWideBlock[];
  blocksAfter: readonly VenueWideBlock[];
  from: string;
  to: string;
};

/**
 * After the business was opened for longer on particular dates (UX audit AS-4 and SE-4; the web's
 * `BusinessClosuresSection`): the offer to open its calendars for longer on them too. Runs after the
 * save and never undoes it: if the calendars cannot be loaded, there is no offer.
 */
export function useSpecialDayCalendarOffer(): {
  offerCard: ReactNode;
  clearOffer: () => void;
  offerDates: (saved: Saved) => Promise<void>;
} {
  const accessToken = useAccessToken();
  const [shown, setShown] = useState<{ key: number; offers: CalendarOffer[]; total: number } | null>(null);
  const clearOffer = useCallback(() => setShown(null), []);

  const offerDates = useCallback(
    async ({ blocksBefore, blocksAfter, ...rest }: Saved) => {
      if (!accessToken) return;
      const venueWide = (blocks: readonly VenueWideBlock[]) => blocks.filter((b) => b.service_id == null);
      try {
        const [roster, leave] = await Promise.all([
          apiFetch<PractitionersResponse>('/api/venue/practitioners?roster=1', { accessToken }),
          // Not knowing who is away only means a calendar on leave may be offered, and its save says so.
          apiFetch<{ periods?: LeavePeriod[] }>(
            `/api/venue/practitioner-leave?${new URLSearchParams({ from: rest.from, to: rest.to })}`,
            { accessToken },
          ).catch(() => ({ periods: [] as LeavePeriod[] })),
        ]);
        const calendars = roster.practitioners ?? [];
        const offers = datedCalendarOffers({
          ...rest,
          calendars,
          blocksBefore: venueWide(blocksBefore),
          blocksAfter: venueWide(blocksAfter),
          leave: leave.periods ?? [],
        });
        setShown(offers.length > 0 ? { key: Date.now(), offers, total: offerCalendars(calendars).length } : null);
      } catch {
        setShown(null);
      }
    },
    [accessToken],
  );

  const offerCard = shown ? (
    <CalendarHoursOffer key={shown.key} offers={shown.offers} total={shown.total} onDismiss={clearOffer} />
  ) : null;
  return { offerCard, clearOffer, offerDates };
}
