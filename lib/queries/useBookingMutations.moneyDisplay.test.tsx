/**
 * A status change drops the server's money block from the cache (codebase health plan §2.5): it
 * was worked out for the old status, so until the refetch the screen works the money out from the
 * new one rather than showing "Deposit due" on a booking just cancelled.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { type ReactNode } from 'react';

jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));

let mockPatchAnswer: unknown = {};
let mockRelease: () => void = () => {};
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: () =>
    new Promise((resolve) => {
      mockRelease = () => resolve(mockPatchAnswer);
    }),
}));

import { queryKeys } from '@/lib/queries/keys';
import { useUpdateBookingStatus } from '@/lib/queries/useBookingMutations';
import type { BookingDetail, MoneyDisplay } from '@/types/booking-detail';
import type { BookingsListResponse } from '@/types/booking-list';

const block: MoneyDisplay = {
  v: 1,
  currency: 'GBP',
  word: 'deposit',
  paid_in_full: false,
  owes_capture: true,
  deposit_failed: false,
  owes_nothing: false,
  card_state: null,
  badge: { text: 'Deposit due {amount}', pence: 2000, tone: 'warning' },
  total_pence: 5000,
  visit_total_pence: null,
  paid_pence: 0,
  online_paid_pence: null,
  balance_due_pence: 5000,
  header: { text: '{amount} due', pence: 5000 },
  lines: [],
};

let client: QueryClient;
function Wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const detailKey = queryKeys.bookings.detail('token-A', 'bk-1');
const listKey = [...queryKeys.bookings.all(), 'list-test'];

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
  client.setQueryData<BookingDetail>(detailKey, {
    id: 'bk-1',
    status: 'Booked',
    deposit_status: 'Pending',
    money_display: block,
  } as BookingDetail);
  client.setQueryData<BookingsListResponse>(listKey, {
    bookings: [
      {
        id: 'bk-1',
        booking_date: '2026-12-10',
        booking_time: '10:00',
        party_size: 1,
        status: 'Booked',
        guest_name: 'Ana',
        deposit_status: 'Pending',
        money_display: block,
      },
    ],
  });
});
afterEach(() => client.clear());

it('drops the money block on the optimistic status change, from the detail and the list', async () => {
  const { result } = await renderHook(() => useUpdateBookingStatus('bk-1'), { wrapper: Wrapper });
  await act(async () => {
    result.current.mutate('Cancelled');
    await flush();
  });
  const detail = client.getQueryData<BookingDetail>(detailKey);
  expect(detail?.status).toBe('Cancelled');
  expect(detail?.money_display).toBeUndefined();
  expect(client.getQueryData<BookingsListResponse>(listKey)?.bookings[0]?.money_display).toBeUndefined();
});

it("keeps a fresh block the PATCH answer carries, and drops the old one when it carries none", async () => {
  const { result } = await renderHook(() => useUpdateBookingStatus('bk-1'), { wrapper: Wrapper });
  // Put the old block back after the optimistic patch, as if it had not been dropped there.
  mockPatchAnswer = { id: 'bk-1', status: 'Cancelled' };
  await act(async () => {
    result.current.mutate('Cancelled');
    await flush();
    client.setQueryData<BookingDetail>(detailKey, (prev) => ({ ...(prev as BookingDetail), money_display: block }));
    mockRelease();
    await flush();
  });
  expect(client.getQueryData<BookingDetail>(detailKey)?.money_display).toBeUndefined();

  const fresh = { ...block, owes_nothing: true, badge: null };
  mockPatchAnswer = { id: 'bk-1', status: 'Booked', money_display: fresh };
  await act(async () => {
    result.current.mutate('Booked');
    await flush();
    mockRelease();
    await flush();
  });
  expect(client.getQueryData<BookingDetail>(detailKey)?.money_display).toEqual(fresh);
});
