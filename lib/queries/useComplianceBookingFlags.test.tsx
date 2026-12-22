/** The flags route takes 500 bookings and refuses the whole request past that (search on any date). */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockApiFetch = jest.fn((..._args: unknown[]) => Promise.resolve({ flags: {} }));
jest.mock('@/lib/env', () => ({ isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/lib/api/client', () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));

import { useComplianceBookingFlags } from '@/lib/queries/useCompliance';

it('asks about the first 500, so the bookings on screen keep their flags', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const ids = Array.from({ length: 620 }, (_, i) => `b-${i}`);
  const { result } = await renderHook(() => useComplianceBookingFlags(ids), { wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  const body = JSON.parse((mockApiFetch.mock.calls[0]![1] as { body: string }).body) as { booking_ids: string[] };
  expect(body.booking_ids).toEqual(ids.slice(0, 500));
});
