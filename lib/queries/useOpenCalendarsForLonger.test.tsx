/** AS-4: the stored hours are read again and only added to, and one refusal does not stop the rest. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';

const mockApiFetch = jest.fn();
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/lib/api/client', () => {
  const actual = jest.requireActual<typeof import('@/lib/api/client')>('@/lib/api/client');
  return { ...actual, apiFetch: (...args: unknown[]) => mockApiFetch(...args) };
});

import { ApiError } from '@/lib/api/client';
import { useOpenCalendarsForLonger, type OpenCalendarsResult } from '@/lib/queries/useOpenCalendarsForLonger';

const offer = (id: string, name: string) => ({
  id,
  name,
  looksIntended: false,
  days: [{ key: '4', label: 'Thursday', now: [{ start: 540, end: 1020 }], next: [{ start: 540, end: 1200 }] }],
});

it('reads the roster again, adds to what is stored, and reports what failed', async () => {
  mockApiFetch.mockImplementation((path: string, init: { method?: string; body?: string }) => {
    if (!init.method) {
      return Promise.resolve({
        practitioners: [
          { id: 'a', name: 'Hannah', working_hours: { '4': [{ start: '08:00', end: '17:00' }], '5': [{ start: '10:00', end: '12:00' }] } },
          { id: 'b', name: 'Sam', working_hours: {} },
        ],
      });
    }
    return JSON.parse(init.body!).id === 'b' ? Promise.reject(new ApiError('Not allowed.', 403)) : Promise.resolve({});
  });
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const { result } = await renderHook(() => useOpenCalendarsForLonger(), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  let out: OpenCalendarsResult | undefined;
  await act(async () => {
    out = await result.current.mutateAsync([offer('b', 'Sam'), offer('a', 'Hannah'), offer('gone', 'Old')]);
  });
  expect(out).toEqual({
    saved: ['a'],
    failed: [
      { id: 'b', name: 'Sam', message: 'Not allowed.' },
      { id: 'gone', name: 'Old', message: 'This calendar is no longer there.' },
    ],
  });
  const patch = mockApiFetch.mock.calls.find(([, i]) => i.method === 'PATCH' && i.body.includes('"a"'));
  expect(JSON.parse(patch![1].body)).toEqual({
    id: 'a',
    working_hours: { '4': [{ start: '08:00', end: '20:00' }], '5': [{ start: '10:00', end: '12:00' }] },
  });
});
