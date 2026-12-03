import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useMemo, type ComponentType } from 'react';

import { OfflineDiaryView } from '@/components/calendar/offline/OfflineDiaryView';
import { useIsOffline } from '@/lib/network/useIsOffline';
import { offlineDiarySiteKey } from '@/lib/offline-diary/store';
import { useOfflineDiarySaver } from '@/lib/offline-diary/useOfflineDiarySaver';
import { siteQueryKeyHash } from '@/lib/queries/queryClient';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { useAvailabilityBlocks } from '@/lib/queries/useAvailabilityBlocks';
import { usePractitioners } from '@/lib/queries/usePractitioners';
import { useChosenSiteId } from '@/lib/sites/active-site';
import { useAuth } from '@/providers/AuthProvider';
import { useVenueContext } from '@/providers/VenueProvider';

/** The live diary has something to draw: its calendars and a day of the grid, for this site. */
export function liveDiaryLoaded(client: QueryClient): boolean {
  const ofSite = (prefix: readonly unknown[]) =>
    client
      .getQueryCache()
      .findAll({ queryKey: prefix })
      .some((q) => q.state.data != null && q.queryHash === siteQueryKeyHash(q.queryKey));
  return ofSite(queryKeys.practitioners.all()) && ofSite([...queryKeys.calendar.all(), 'grid']);
}

/**
 * The Calendar tab's offline door (AP-7, UX plan Phase 6).
 *
 * Online, or offline with the diary already loaded in this session (React Query keeps it and holds
 * changes until the connection returns), it is the live diary as before. Offline with nothing
 * loaded, which is every cold start without signal, it is the saved read-only diary instead of
 * empty and error states.
 *
 * It also keeps the saved copy current while the tab is open (`useOfflineDiarySaver`).
 */
export function CalendarOfflineGate({ live: Live }: { live: ComponentType }) {
  const offline = useIsOffline();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const chosenSiteId = useChosenSiteId();
  const { venue } = useVenueContext();
  const accessToken = useAccessToken();
  // The same roster query the diary runs (deduplicated by React Query), in the diary's order.
  const practitionersQuery = usePractitioners({ includeInactive: true });
  // The same closures feed the diary reads (deduplicated), so saved hours match the live header.
  const availabilityBlocks = useAvailabilityBlocks();
  const calendarIds = useMemo(
    () =>
      [...(practitionersQuery.data?.practitioners ?? [])]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((p) => p.id),
    [practitionersQuery.data],
  );

  useOfflineDiarySaver({
    enabled: venue != null,
    userId: user?.id ?? null,
    siteKey: offlineDiarySiteKey(chosenSiteId),
    venueName: venue?.name ?? null,
    timeZone: venue?.timezone ?? 'Europe/London',
    accessToken,
    calendarIds,
    openingHours: venue?.opening_hours ?? null,
    venueWideBlocks: availabilityBlocks.data ?? null,
  });

  if (offline && !liveDiaryLoaded(queryClient)) return <OfflineDiaryView />;
  return <Live />;
}
