import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';

const mockApiFetch = jest.fn();
jest.mock('@/lib/env', () => ({ isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/lib/api/client', () => {
  const actual = jest.requireActual<typeof import('@/lib/api/client')>('@/lib/api/client');
  return { ...actual, apiFetch: (...args: unknown[]) => mockApiFetch(...args) };
});

import { useBookingsRange } from '@/lib/queries/useBookingsRange';

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

/** PERF-2: the Bookings tab asks for a range a page at a time and hears when there are more. */
describe('useBookingsRange', () => {
  it('asks for a page of the range and passes on that there are more', async () => {
    mockApiFetch.mockResolvedValue({ bookings: [{ id: 'b1' }], truncated: true, max_rows: 500 });
    const { result } = await renderHook(
      () => useBookingsRange({ from: '2026-12-01', to: '2026-12-31', limit: 500 }),
      { wrapper: makeWrapper() },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [path] = mockApiFetch.mock.calls[0] as [string];
    const url = new URL(path, 'https://api.test');
    expect(url.searchParams.get('from')).toBe('2026-12-01');
    expect(url.searchParams.get('to')).toBe('2026-12-31');
    expect(url.searchParams.get('limit')).toBe('500');
    expect(result.current.data?.truncated).toBe(true);
    expect(result.current.data?.max_rows).toBe(500);
  });

  it('asks for the whole range when no page size is given (the waiting-for-card count)', async () => {
    mockApiFetch.mockResolvedValue({ bookings: [] });
    const { result } = await renderHook(
      () => useBookingsRange({ from: '2026-12-01', to: '2027-02-28', cardState: 'waiting' }),
      { wrapper: makeWrapper() },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [path] = mockApiFetch.mock.calls[0] as [string];
    expect(new URL(path, 'https://api.test').searchParams.has('limit')).toBe(false);
  });
});
