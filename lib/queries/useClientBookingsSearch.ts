import { useQueries } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import {
  CLIENT_SEARCH_DEBOUNCE_MS,
  CLIENT_SEARCH_MIN_LENGTH,
  clientSearchParams,
} from '@/components/calendar/calendar-client-search';
import { apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { keyScope, queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { useGuests } from '@/lib/queries/useGuests';
import type { BookingListRow, BookingsListResponse } from '@/types/booking-list';

/**
 * Any date at all. Asked as a range, which the list route reads in pages, rather than as
 * `guest_history=1`, which stops at 250 rows earliest first: a weekly client of five years would
 * lose exactly the bookings still to come.
 */
const ANY_DATE = { from: '2000-01-01', to: '2099-12-31' } as const;

/** Prefix of every found client's bookings, under `bookings.all()` so any booking write refreshes them. */
export const clientBookingsSearchKey = () => [...queryKeys.bookings.all(), 'clientSearch'] as const;

export interface ClientBookingsSearch {
  /** Something long enough to look a client up by has been typed. */
  active: boolean;
  /** Still finding the clients or reading their bookings. */
  loading: boolean;
  /** The clients could not be searched, or some of their bookings could not be read. */
  failed: boolean;
  retry: () => void;
  /** Every booking of the clients found, on any date. */
  rows: BookingListRow[];
  clientIds: ReadonlySet<string>;
  /** More clients match than are listed: type more of the name. */
  moreClients: boolean;
}

const NO_ROWS: BookingListRow[] = [];
const NO_CLIENTS: ReadonlySet<string> = new Set();

/**
 * The Appointments search, on every date (UX audit AD-4): finds the clients who match what was
 * typed, with the same search the diary's toolbar uses, then reads each one's bookings whenever
 * they are. This business's own clients only: a linked business's client list is not ours to search.
 */
export function useClientBookingsSearch(search: string, options?: { enabled?: boolean }): ClientBookingsSearch {
  const accessToken = useAccessToken();
  const typed = search.trim();
  const [settled, setSettled] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), CLIENT_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const active = (options?.enabled ?? true) && typed.length >= CLIENT_SEARCH_MIN_LENGTH;
  const asking = active && settled.length >= CLIENT_SEARCH_MIN_LENGTH;
  const clientsQuery = useGuests(clientSearchParams(settled), { enabled: asking });
  // The query keeps the last term's clients while the next loads: those are not this term's answer.
  const answered = asking && settled === typed && clientsQuery.data !== undefined && !clientsQuery.isPlaceholderData;
  // With no connection a read waits rather than fails. That is not "nobody found".
  const clientsWaiting = asking && !answered && clientsQuery.isPaused;
  const clients = useMemo(
    () => (answered && !clientsQuery.isError ? (clientsQuery.data?.guests ?? []) : []),
    [answered, clientsQuery.data, clientsQuery.isError],
  );

  const bookings = useQueries({
    queries: clients.map((client) => ({
      queryKey: [...clientBookingsSearchKey(), keyScope(accessToken), client.id] as const,
      enabled: isBackendConfigured() && accessToken !== null,
      queryFn: async (): Promise<BookingsListResponse> => {
        if (!accessToken) throw new Error('Missing access token');
        const params = new URLSearchParams({ guest: client.id, ...ANY_DATE });
        return apiFetch<BookingsListResponse>(`/api/venue/bookings/list?${params}`, { accessToken });
      },
    })),
    combine: (results) => ({
      loading: results.some((r) => r.isLoading),
      failed: results.some((r) => r.isError || (r.isPaused && r.data === undefined)),
      rows: results.flatMap((r) => r.data?.bookings ?? []),
      retry: () => results.forEach((r) => (r.isError ? void r.refetch() : undefined)),
    }),
  });

  const clientIds = useMemo(
    () => (clients.length > 0 ? new Set(clients.map((c) => c.id)) : NO_CLIENTS),
    [clients],
  );
  const total = clientsQuery.data?.total_count ?? clientsQuery.data?.total ?? 0;

  return {
    active,
    loading: active && ((!answered && !clientsQuery.isError && !clientsWaiting) || bookings.loading),
    failed: active && (clientsQuery.isError || clientsWaiting || bookings.failed),
    retry: () => {
      if (clientsQuery.isError) void clientsQuery.refetch();
      bookings.retry();
    },
    rows: active && bookings.rows.length > 0 ? bookings.rows : NO_ROWS,
    clientIds,
    moreClients: clients.length > 0 && total > clients.length,
  };
}
