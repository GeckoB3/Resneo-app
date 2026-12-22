/**
 * AD-4 (UX audit): searching a client on the Appointments tab found only bookings on the dates
 * shown. The hook finds the clients, then reads each one's bookings on any date.
 */
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockApiFetch = jest.fn();
jest.mock('@/lib/env', () => ({ isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/lib/api/client', () => {
  const actual = jest.requireActual<typeof import('@/lib/api/client')>('@/lib/api/client');
  return { ...actual, apiFetch: (...args: unknown[]) => mockApiFetch(...args) };
});

import { useClientBookingsSearch } from '@/lib/queries/useClientBookingsSearch';

let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** What the server holds: two Sarahs, one with a booking next year. */
let guestsReply: () => Promise<unknown>;
let bookingsFail = false;
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  bookingsFail = false;
  guestsReply = async () => ({ guests: [{ id: 'g1' }, { id: 'g2' }], total: 2, total_count: 2, page: 0, limit: 10 });
  mockApiFetch.mockReset();
  mockApiFetch.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/venue/guests?')) return guestsReply();
    if (bookingsFail) throw new Error('no');
    const guest = new URL(url, 'https://x').searchParams.get('guest');
    return { bookings: [{ id: `b-${guest}`, guest_id: guest, booking_date: '2027-03-01' }] };
  });
});

const calls = () => mockApiFetch.mock.calls.map((c) => new URL(c[0] as string, 'https://x'));

describe('useClientBookingsSearch', () => {
  it('reads every date of every client who matches', async () => {
    const { result } = await renderHook(() => useClientBookingsSearch('sarah'), { wrapper });
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current).toMatchObject({ active: true, loading: false, failed: false, moreClients: false });
    expect([...result.current.clientIds]).toEqual(['g1', 'g2']);
    const lists = calls().filter((u) => u.pathname.endsWith('/bookings/list'));
    expect(lists.map((u) => u.searchParams.get('guest'))).toEqual(['g1', 'g2']);
    // A range that holds any booking a business could have, not the capped history read.
    expect(lists[0]!.searchParams.get('from')! < '2010-01-01').toBe(true);
    expect(lists[0]!.searchParams.get('to')! > '2050-01-01').toBe(true);
    expect(lists[0]!.searchParams.get('guest_history')).toBeNull();
  });

  it('asks for nothing until two letters are typed, or when this business is not in the list', async () => {
    const short = await renderHook(() => useClientBookingsSearch('s'), { wrapper });
    expect(short.result.current.active).toBe(false);
    const off = await renderHook(() => useClientBookingsSearch('sarah', { enabled: false }), { wrapper });
    expect(off.result.current).toMatchObject({ active: false, loading: false, rows: [] });
    expect(mockApiFetch).not.toHaveBeenCalled();
  });

  it('is still looking while a new word settles, and never shows the last word’s clients as the answer', async () => {
    const { result, rerender } = await renderHook(({ q }: { q: string }) => useClientBookingsSearch(q), {
      wrapper,
      initialProps: { q: 'sarah' },
    });
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    guestsReply = async () => ({ guests: [], total: 0, total_count: 0, page: 0, limit: 10 });
    await rerender({ q: 'george' });
    expect(result.current.loading).toBe(true);
    expect(result.current.rows).toEqual([]);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.rows).toEqual([]);
  });

  it('says when it could not look, and looks again when asked', async () => {
    bookingsFail = true;
    const { result } = await renderHook(() => useClientBookingsSearch('sarah'), { wrapper });
    await waitFor(() => expect(result.current.failed).toBe(true));
    bookingsFail = false;
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.failed).toBe(false));
    expect(result.current.rows).toHaveLength(2);
  });

  it('says it could not look when there is no connection, never that nobody was found', async () => {
    onlineManager.setOnline(false);
    try {
      const { result } = await renderHook(() => useClientBookingsSearch('sarah'), { wrapper });
      await waitFor(() => expect(result.current.failed).toBe(true));
      expect(result.current).toMatchObject({ active: true, loading: false, rows: [] });
      await act(async () => onlineManager.setOnline(true));
      await waitFor(() => expect(result.current.rows).toHaveLength(2));
      expect(result.current.failed).toBe(false);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('says when more clients match than it lists', async () => {
    guestsReply = async () => ({ guests: [{ id: 'g1' }], total: 40, total_count: 40, page: 0, limit: 10 });
    const { result } = await renderHook(() => useClientBookingsSearch('sarah'), { wrapper });
    await waitFor(() => expect(result.current.moreClients).toBe(true));
  });
});
