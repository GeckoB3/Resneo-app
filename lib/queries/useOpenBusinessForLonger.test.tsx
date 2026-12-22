/** AS-4: the business's stored hours are read again, only added to, and never replaced wholesale. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';

const mockApiFetch = jest.fn();
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/lib/api/client', () => {
  const actual = jest.requireActual<typeof import('@/lib/api/client')>('@/lib/api/client');
  return { ...actual, apiFetch: (...args: unknown[]) => mockApiFetch(...args) };
});

import { useOpenBusinessForLonger } from '@/lib/queries/useOpenBusinessForLonger';
import { useOpenCalendarsForLonger } from '@/lib/queries/useOpenCalendarsForLonger';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>{children}</QueryClientProvider>
);
const day = (key: string) => ({ key, label: key, now: [{ start: 540, end: 1020 }], next: [{ start: 540, end: 1200 }] });
const sent = () =>
  mockApiFetch.mock.calls
    .filter(([, init]) => init.method)
    .map(([path, init]) => ({ path, method: init.method, body: JSON.parse(init.body) }));

beforeEach(() => mockApiFetch.mockReset());

it('opens the business every week without touching what changed on another screen', async () => {
  const friday = { periods: [{ open: '10:00', close: '12:00' }] };
  mockApiFetch.mockImplementation((_path: string, init: { method?: string }) =>
    Promise.resolve(init.method ? {} : { opening_hours: { '4': { periods: [{ open: '08:00', close: '17:00' }] }, '5': friday } }),
  );
  const { result } = await renderHook(() => useOpenBusinessForLonger(), { wrapper });
  await act(async () => result.current.mutateAsync({ offer: { days: [day('4')], alsoOpens: [] }, on: 'week' }));
  expect(sent()).toEqual([
    {
      path: '/api/venue/opening-hours',
      method: 'PATCH',
      body: { '4': { periods: [{ open: '08:00', close: '20:00' }] }, '5': friday },
    },
  ]);
});

it('opens a date with its own special day, or lengthens the one already there', async () => {
  const own = { id: 'own', service_id: null, block_type: 'amended_hours', date_start: '2026-12-24', date_end: '2026-12-24', override_periods: [{ open: '10:00', close: '16:00' }] };
  mockApiFetch.mockImplementation((_path: string, init: { method?: string }) => Promise.resolve(init.method ? {} : { blocks: [own] }));
  const { result } = await renderHook(() => useOpenBusinessForLonger(), { wrapper });
  await act(async () => result.current.mutateAsync({ offer: { days: [day('2026-12-23'), day('2026-12-24')], alsoOpens: [] }, on: 'dates' }));
  const override_periods = [{ open: '09:00', close: '20:00' }];
  const path = '/api/venue/availability-blocks?acknowledge_affected_bookings=true';
  expect(sent()).toEqual([
    { path, method: 'POST', body: { block_type: 'amended_hours', service_id: null, reason: null, date_start: '2026-12-23', date_end: '2026-12-23', override_periods } },
    { path, method: 'PATCH', body: { id: 'own', override_periods } },
  ]);
});

it('opens a calendar on the dates only, never every week', async () => {
  mockApiFetch.mockImplementation((_path: string, init: { method?: string }) =>
    Promise.resolve(init.method ? {} : { practitioners: [{ id: 'a', name: 'Hannah', working_hours: {} }] }),
  );
  const { result } = await renderHook(() => useOpenCalendarsForLonger(), { wrapper });
  await act(async () => {
    await result.current.mutateAsync([{ id: 'a', name: 'Hannah', looksIntended: false, days: [day('2026-12-23'), day('2026-12-24')] }]);
  });
  expect(sent()).toEqual([
    {
      path: '/api/venue/calendar-amended-hours',
      method: 'PUT',
      body: { practitioner_id: 'a', date_start: '2026-12-23', date_end: '2026-12-24', periods: [{ start: '09:00', end: '20:00' }], reason: null },
    },
  ]);
});
