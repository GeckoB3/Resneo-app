/**
 * A visit with a person per service: only the month's days the whole visit has a time on stay
 * green (web PB-7, 13 Dec 2026), and each day's answer is kept for the Time step.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';

const mockApiFetch = jest.fn();
jest.mock('@/lib/env', () => ({ isBackendConfigured: () => true, getApiUrl: () => 'https://api.test' }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/lib/api/client', () => {
  const actual = jest.requireActual<typeof import('@/lib/api/client')>('@/lib/api/client');
  return { ...actual, apiFetch: (...args: unknown[]) => mockApiFetch(...args) };
});

import { serialiseServiceChainParam } from '@/lib/booking/service-chain';
import { chainAvailabilityKey } from '@/lib/queries/useChainAvailability';
import { useVisitMonthDays } from '@/lib/queries/useVisitMonthDays';

const chain = [
  { service_id: 'root-tint', practitioner_id: 'rachel' },
  { service_id: 'skin-fade', practitioner_id: 'david' },
];

const withTimes = { practitioners: [{ id: 'rachel', name: 'Rachel', slots: [{ start_time: '10:45' }] }] };
const noTimes = { practitioners: [{ id: 'rachel', name: 'Rachel', slots: [] }] };

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

beforeEach(() => mockApiFetch.mockReset());

it('keeps only the days the whole visit fits, and remembers each day for the Time step', async () => {
  mockApiFetch.mockImplementation(async (path: string) =>
    path.includes('date=2026-12-21') ? withTimes : noTimes,
  );
  const { client, wrapper } = setup();
  const { result } = await renderHook(
    () =>
      useVisitMonthDays({
        venueId: 'venue-1',
        practitionerId: 'rachel',
        chain,
        dates: ['2026-12-21', '2026-12-22'],
      }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.data).toEqual(['2026-12-21']));
  expect(mockApiFetch).toHaveBeenCalledTimes(2);
  expect(String(mockApiFetch.mock.calls[0]![0])).toContain('services=');
  const remembered = client.getQueryData(
    chainAvailabilityKey({
      accessToken: 'token-A',
      venueId: 'venue-1',
      date: '2026-12-22',
      practitionerId: 'rachel',
      chainKey: serialiseServiceChainParam(chain),
    }),
  );
  expect(remembered).toEqual(noTimes);
});

it('leaves a day green when it could not be asked', async () => {
  mockApiFetch.mockRejectedValue(new Error('offline'));
  const { wrapper } = setup();
  const { result } = await renderHook(
    () => useVisitMonthDays({ venueId: 'venue-1', practitionerId: 'rachel', chain, dates: ['2026-12-21'] }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.data).toEqual(['2026-12-21']));
});

it('asks nothing for a visit with one person', async () => {
  const { wrapper } = setup();
  await renderHook(
    () => useVisitMonthDays({ venueId: 'venue-1', practitionerId: 'rachel', chain: null, dates: ['2026-12-21'] }),
    { wrapper },
  );
  expect(mockApiFetch).not.toHaveBeenCalled();
});
