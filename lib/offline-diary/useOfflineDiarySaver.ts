import { useQueryClient, type Query } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { apiFetch } from '@/lib/api/client';
import { venueDayHours, type VenueWideBlock } from '@/lib/calendar/venue-closures';
import { useVenueToday } from '@/lib/dates/use-venue-today';
import { useIsOffline } from '@/lib/network/useIsOffline';
import {
  buildOfflineDays,
  mergeOfflineDays,
  offlineDiaryDates,
  OFFLINE_DIARY_VERSION,
  type OfflineDiaryDay,
} from '@/lib/offline-diary/snapshot';
import { isOfflineDiarySupported, saveOfflineDiary } from '@/lib/offline-diary/store';
import { siteQueryKeyHash } from '@/lib/queries/queryClient';
import { keyScope, queryKeys } from '@/lib/queries/keys';
import type { BookingDetail } from '@/types/booking-detail';
import type { CalendarGridResponse } from '@/types/calendar-grid';
import type { OpeningHours } from '@/types/venue';

/** How often today and tomorrow are fetched for the copy while the diary is open online. */
export const OFFLINE_DIARY_REFRESH_MS = 5 * 60_000;
/** Saves are gathered for this long, so a burst of answers writes the file once. */
const SAVE_DEBOUNCE_MS = 800;

export type OfflineDiarySaverInput = {
  enabled: boolean;
  userId: string | null;
  siteKey: string;
  venueName: string | null;
  timeZone: string;
  accessToken: string | null;
  /** The roster's calendar ids, in the diary's order (the same list the diary asks the grid for). */
  calendarIds: readonly string[];
  /** The business's weekly hours, and its closures and amended hours, to save hours as the live diary shows them. */
  openingHours?: OpeningHours | null;
  venueWideBlocks?: VenueWideBlock[] | null;
};

type GridKey = readonly [string, string, string, string | null, string | null, string | null, string | null];

/** The grid query's range when this is a whole-roster grid answer for the site in use, else null. */
export function gridQueryRange(
  query: Pick<Query, 'queryKey' | 'queryHash'>,
  calendarIdsKey: string,
): { from: string; to: string } | null {
  const key = query.queryKey as unknown as GridKey;
  if (key[1] !== 'calendar' || key[2] !== 'grid') return null;
  if (key[4] !== calendarIdsKey || !key[5] || !key[6]) return null;
  // Another site's answer (kept until the switch clears the cache) is never saved here.
  if (query.queryHash !== siteQueryKeyHash(query.queryKey)) return null;
  return { from: key[5], to: key[6] };
}

/**
 * Keep the offline diary current (AP-7). While the Calendar tab is open with a connection:
 *
 * 1. today and tomorrow are fetched for the copy (once now, then every five minutes), and
 * 2. every whole-roster calendar-grid answer covering either day (the diary's own loads and its
 *    minute polls included) is folded in and saved, encrypted.
 *
 * Phone numbers come only from booking details already loaded on this phone, and never for a
 * viewer from whom contact details are hidden. Nothing is saved for a signed-out phone or once the
 * signed-in person has changed.
 */
export function useOfflineDiarySaver(input: OfflineDiarySaverInput): void {
  const { userId, siteKey, venueName, timeZone, accessToken } = input;
  // A build without the native encryption (1.3.1 and older) can save nothing, so it fetches nothing
  // for the copy either: no extra request every five minutes (owner, 4 Dec 2026).
  const enabled = input.enabled && isOfflineDiarySupported();
  const queryClient = useQueryClient();
  const offline = useIsOffline();
  const calendarIdsKey = input.calendarIds.join(',');
  const today = useVenueToday(timeZone);
  const hasToken = accessToken !== null;
  // The token rotates hourly; the runs below read the latest one rather than restarting.
  const tokenRef = useRef(accessToken);
  useEffect(() => {
    tokenRef.current = accessToken;
  }, [accessToken]);
  // Read when an answer is folded in, so a change of hours does not restart the saver.
  const hoursRef = useRef({ openingHours: input.openingHours ?? null, blocks: input.venueWideBlocks ?? null });
  useEffect(() => {
    hoursRef.current = { openingHours: input.openingHours ?? null, blocks: input.venueWideBlocks ?? null };
  }, [input.openingHours, input.venueWideBlocks]);

  // 1. Fetch today and tomorrow for the copy.
  useEffect(() => {
    if (!enabled || offline || !hasToken || !calendarIdsKey) return;
    const [from, to] = offlineDiaryDates(today);
    const run = () => {
      const token = tokenRef.current;
      if (!token) return;
      void queryClient
        .fetchQuery({
          queryKey: queryKeys.calendar.grid(token, calendarIdsKey, from, to),
          staleTime: OFFLINE_DIARY_REFRESH_MS,
          queryFn: () =>
            apiFetch<CalendarGridResponse>(
              `/api/venue/calendar-grid?${new URLSearchParams({ calendar_ids: calendarIdsKey, start_date: from, end_date: to })}`,
              { accessToken: token },
            ),
        })
        .catch(() => undefined);
    };
    run();
    const timer = setInterval(run, OFFLINE_DIARY_REFRESH_MS);
    return () => clearInterval(timer);
  }, [enabled, offline, hasToken, calendarIdsKey, today, queryClient]);

  // 2. Fold every grid answer for today or tomorrow into the copy, and save it.
  useEffect(() => {
    if (!enabled || !userId || !calendarIdsKey) return;
    const dates = offlineDiaryDates(today);
    let days: OfflineDiaryDay[] = [];
    let savedAtMs = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const phoneFor = (bookingId: string): string | null => {
      const detail = queryClient.getQueryData<BookingDetail>(
        queryKeys.bookings.detail(tokenRef.current, bookingId),
      );
      if (!detail || detail.contacts_hidden) return null;
      return detail.guest?.phone?.trim() || null;
    };

    const save = () => {
      timer = null;
      // Signed out (or someone else signed in) since: never write their diary.
      if (keyScope(null) !== userId || days.length === 0) return;
      void saveOfflineDiary({
        v: OFFLINE_DIARY_VERSION,
        userId,
        siteKey,
        venueName,
        timeZone,
        savedAt: new Date(savedAtMs || Date.now()).toISOString(),
        days,
      });
    };

    const consider = (query: Query) => {
      const range = gridQueryRange(query, calendarIdsKey);
      const data = query.state.data as CalendarGridResponse | undefined;
      if (!range || !data || query.state.status !== 'success') return;
      const covered = dates.filter((d) => d >= range.from && d <= range.to);
      if (covered.length === 0) return;
      const venueHoursFor = (date: string) => {
        const { openingHours, blocks } = hoursRef.current;
        return openingHours ? venueDayHours(openingHours, date, blocks) : null;
      };
      days = mergeOfflineDays(days, buildOfflineDays(data, covered, phoneFor, venueHoursFor), today);
      savedAtMs = Math.max(savedAtMs, query.state.dataUpdatedAt);
      if (timer) clearTimeout(timer);
      timer = setTimeout(save, SAVE_DEBOUNCE_MS);
    };

    const cache = queryClient.getQueryCache();
    for (const query of cache.getAll()) consider(query);
    const unsubscribe = cache.subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'success') consider(event.query);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [enabled, userId, siteKey, venueName, timeZone, calendarIdsKey, today, queryClient]);
}
