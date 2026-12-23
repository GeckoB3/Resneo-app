import { focusManager, useQueryClient, type Query, type QueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';

import { OfflineDiaryView } from '@/components/calendar/offline/OfflineDiaryView';
import { ApiError } from '@/lib/api/client';
import { getServerReach, subscribeServerReach } from '@/lib/network/server-reach';
import { useIsOffline } from '@/lib/network/useIsOffline';
import { isOfflineDiarySupported, offlineDiarySiteKey } from '@/lib/offline-diary/store';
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

/** While the saved diary stands in for want of an answer, how often the server is asked again. */
export const STAND_IN_RETRY_MS = 10_000;

/** One of the two reads the diary cannot be drawn without, for the site in use. */
function isDiaryQuery(query: Query): boolean {
  const { queryKey } = query;
  const under = (prefix: readonly unknown[]) => prefix.every((part, i) => queryKey[i] === part);
  if (!under(queryKeys.practitioners.all()) && !under([...queryKeys.calendar.all(), 'grid'])) return false;
  return query.queryHash === siteQueryKeyHash(queryKey);
}

/** The request got no answer at all, as against a refusal or a fault, which the live diary explains. */
function gotNoAnswer(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status === 408);
}

/**
 * The saved diary should stand in although the phone says it is connected: Wi-Fi with no internet.
 *
 * It starts when one of the diary's own reads fails for want of an answer (its retry included) with
 * nothing on screen to keep, or at once when the app already knows on opening the tab. It ends at the
 * first answer of any kind. Changes of state only: a failure still in the cache after the answer
 * would otherwise bring it straight back.
 */
function useStandIn(queryClient: QueryClient, askAgain: () => void): boolean {
  const [standIn, setStandIn] = useState(() => getServerReach() === false && !liveDiaryLoaded(queryClient));

  useEffect(() => {
    if (standIn) return;
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      if (!isDiaryQuery(event.query) || !gotNoAnswer(event.action.error)) return;
      if (!liveDiaryLoaded(queryClient)) setStandIn(true);
    });
  }, [standIn, queryClient]);

  const askRef = useRef(askAgain);
  useEffect(() => {
    askRef.current = askAgain;
  }, [askAgain]);

  useEffect(() => {
    if (!standIn) return;
    const settle = () => {
      if (getServerReach() !== true) return;
      setStandIn(false);
      // Everything else that failed meanwhile (the business, the staff check) is asked again as well.
      void queryClient.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' });
    };
    const unsubscribe = subscribeServerReach(settle);
    settle();
    const timer = setInterval(() => {
      if (focusManager.isFocused()) askRef.current();
    }, STAND_IN_RETRY_MS);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [standIn, queryClient]);

  return standIn && isOfflineDiarySupported();
}

/**
 * The Calendar tab's offline door (AP-7, UX plan Phase 6).
 *
 * Online, or offline with the diary already loaded in this session (React Query keeps it and holds
 * changes until the connection returns), it is the live diary as before. Offline with nothing
 * loaded, which is every cold start without signal, it is the saved read-only diary instead of
 * empty and error states. The same goes for Wi-Fi with no internet (`useStandIn`), except that with
 * no saved copy the live diary stays, since it says what went wrong and has Try again.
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

  const standIn = useStandIn(queryClient, () => void practitionersQuery.refetch());

  if (offline && !liveDiaryLoaded(queryClient)) return <OfflineDiaryView />;
  if (standIn) return <OfflineDiaryView none={<Live />} />;
  return <Live />;
}
