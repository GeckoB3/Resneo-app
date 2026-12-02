/**
 * Close the day on the wire (web UX review DD-13, Phase 1): `GET /api/venue/close-the-day` with a
 * Bearer token, `?date=` when asked for a day; the answer read into its shape; a web deploy older
 * than the route (404) read as nothing to show, quietly; any other failure an error the card hides.
 * And the actions: Mark complete starts then completes each service that needs it, through the same
 * PATCH as the booking sheet; No-show marks the lead service once.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';

const mockApiFetch = jest.fn();

jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/lib/env', () => ({
  ...jest.requireActual<typeof import('@/lib/env')>('@/lib/env'),
  isBackendConfigured: () => true,
}));
jest.mock('@/lib/api/client', () => {
  const actual = jest.requireActual<typeof import('@/lib/api/client')>('@/lib/api/client');
  return { ...actual, apiFetch: (...args: unknown[]) => mockApiFetch(...args) };
});

import { ApiError } from '@/lib/api/client';
import { EMPTY_CLOSE_THE_DAY, type CloseDayVisit } from '@/lib/close-the-day/close-the-day';
import { MarkCompleteError, useCloseTheDay, useCloseTheDayActions } from '@/lib/queries/useCloseTheDay';

const visit: CloseDayVisit = {
  booking_id: 'b1',
  group_booking_id: null,
  booking_ids: ['b1'],
  date: '2026-12-02',
  start_time: '10:00',
  end_time: '11:00',
  client_name: 'Jane Murphy',
  services: ['Cut'],
  staff: ['Cara'],
  status: 'Booked',
  arrived: false,
  owed_pence: 4500,
  currency: 'GBP',
  checkout_available: true,
};

const clients: QueryClient[] = [];
function setup() {
  // gcTime Infinity and a clear after each test: a mutation's default 5-minute gc timer keeps
  // jest from exiting.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return { client, wrapper: Wrapper };
}

type Call = { path: string; method: string; body: unknown; accessToken: unknown };
function calls(): Call[] {
  return mockApiFetch.mock.calls.map(([path, options = {}]) => ({
    path: path as string,
    method: (options as { method?: string }).method ?? 'GET',
    body: (options as { body?: string }).body ? JSON.parse((options as { body: string }).body) : undefined,
    accessToken: (options as { accessToken?: string }).accessToken,
  }));
}
const patches = () => calls().filter((c) => c.method === 'PATCH');

beforeEach(() => {
  mockApiFetch.mockReset();
});
afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
});

describe('useCloseTheDay', () => {
  it('asks the route with the Bearer token and reads the answer into its shape', async () => {
    mockApiFetch.mockResolvedValue({
      date: '2026-12-02',
      now_local: '21:40',
      last_end_time: '18:00',
      day_over: true,
      visits: [{ ...visit, start_time: '10:00:00', end_time: '11:00:00' }],
      earlier_visits: [],
      stale_open_sales: [],
    });
    const { wrapper } = setup();
    const { result } = await renderHook(() => useCloseTheDay(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(calls()[0]).toMatchObject({ path: '/api/venue/close-the-day', method: 'GET', accessToken: 'token-A' });
    expect(result.current.data?.day_over).toBe(true);
    expect(result.current.data?.visits).toEqual([visit]);
  });

  it('sends the day when asked for one', async () => {
    mockApiFetch.mockResolvedValue({});
    const { wrapper } = setup();
    const { result } = await renderHook(() => useCloseTheDay('2026-12-01'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(calls()[0].path).toBe('/api/venue/close-the-day?date=2026-12-01');
  });

  it('reads a 404 (a web deploy older than the route) as nothing to show, not an error', async () => {
    mockApiFetch.mockRejectedValue(new ApiError('Not found', 404));
    const { wrapper } = setup();
    const { result } = await renderHook(() => useCloseTheDay(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isError).toBe(false);
    expect(result.current.data).toEqual(EMPTY_CLOSE_THE_DAY);
  });

  it('errors on any other failure', async () => {
    mockApiFetch.mockRejectedValue(new ApiError('Forbidden', 403));
    const { wrapper } = setup();
    const { result } = await renderHook(() => useCloseTheDay(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('useCloseTheDayActions', () => {
  it('Mark complete on a booked visit sends Start, then Complete', async () => {
    mockApiFetch.mockResolvedValue({});
    const { wrapper } = setup();
    const { result } = await renderHook(() => useCloseTheDayActions(), { wrapper });
    await act(async () => {
      await result.current.markComplete(visit);
    });
    expect(patches().map((c) => [c.path, c.body])).toEqual([
      ['/api/venue/bookings/b1', { status: 'Seated' }],
      ['/api/venue/bookings/b1', { status: 'Completed' }],
    ]);
  });

  it("Mark complete on a visit of several follows each service's own status", async () => {
    mockApiFetch.mockImplementation((path: string) =>
      path.startsWith('/api/venue/bookings/list')
        ? Promise.resolve({ bookings: [{ id: 'b1', status: 'Seated' }, { id: 'b2', status: 'Booked' }, { id: 'b3', status: 'Completed' }] })
        : Promise.resolve({}),
    );
    const { wrapper } = setup();
    const { result } = await renderHook(() => useCloseTheDayActions(), { wrapper });
    await act(async () => {
      await result.current.markComplete({ ...visit, status: 'Seated', group_booking_id: 'g1', booking_ids: ['b1', 'b2', 'b3'] });
    });
    expect(calls()[0].path).toBe('/api/venue/bookings/list?group_booking_id=g1');
    expect(patches().map((c) => [c.path, c.body])).toEqual([
      ['/api/venue/bookings/b1', { status: 'Completed' }],
      ['/api/venue/bookings/b2', { status: 'Seated' }],
      ['/api/venue/bookings/b2', { status: 'Completed' }],
    ]);
  });

  it('Mark complete that stops after Start says part of the visit changed', async () => {
    mockApiFetch.mockImplementation((_path: string, options: { body?: string } = {}) =>
      options.body && JSON.parse(options.body).status === 'Completed'
        ? Promise.reject(new ApiError('Cannot complete', 400))
        : Promise.resolve({}),
    );
    const { wrapper } = setup();
    const { result } = await renderHook(() => useCloseTheDayActions(), { wrapper });
    let caught: unknown = null;
    await act(async () => {
      try {
        await result.current.markComplete(visit);
      } catch (error) {
        caught = error;
      }
    });
    expect(caught).toBeInstanceOf(MarkCompleteError);
    expect((caught as MarkCompleteError).partly).toBe(true);
  });

  it('No-show marks the lead service once; the server marks the rest of the visit', async () => {
    mockApiFetch.mockResolvedValue({});
    const { wrapper } = setup();
    const { result } = await renderHook(() => useCloseTheDayActions(), { wrapper });
    await act(async () => {
      await result.current.markNoShow({ ...visit, group_booking_id: 'g1', booking_ids: ['b1', 'b2'] });
    });
    expect(patches().map((c) => [c.path, c.body])).toEqual([['/api/venue/bookings/b1', { status: 'No-Show' }]]);
  });
});
