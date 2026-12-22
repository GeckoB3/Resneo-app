/**
 * A read with nothing saved, asked with no signal, must fail (so its screen says so, with Try again)
 * rather than wait silently: "waiting" looks exactly like an empty answer. One with an earlier
 * answer waits and keeps it on screen.
 */
import { QueryClientProvider, onlineManager, useQuery } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';

import { queryClient } from '@/lib/queries/queryClient';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
afterEach(async () => {
  await cleanup();
  onlineManager.setOnline(true);
  queryClient.clear();
});

it('fails with nothing saved, then answers by itself when the signal returns', async () => {
  onlineManager.setOnline(false);
  const ask = jest.fn().mockRejectedValue(new Error('You seem to be offline.'));
  const { result } = await renderHook(() => useQuery({ queryKey: ['clients'], queryFn: ask, retry: false, gcTime: Infinity }), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.isPaused).toBe(false);

  ask.mockResolvedValue(['Jane']);
  await act(async () => onlineManager.setOnline(true));
  await waitFor(() => expect(result.current.data).toEqual(['Jane']));
});

it('keeps the earlier answer, with no failure, when there is one', async () => {
  const ask = jest.fn().mockResolvedValue(['Jane']);
  const { result } = await renderHook(() => useQuery({ queryKey: ['clients'], queryFn: ask, retry: false, gcTime: Infinity }), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual(['Jane']));

  ask.mockRejectedValue(new Error('You seem to be offline.'));
  await act(async () => onlineManager.setOnline(false));
  await act(async () => void result.current.refetch());
  expect(result.current).toMatchObject({ data: ['Jane'], isError: false });
  expect(ask).toHaveBeenCalledTimes(1);
});

it('leaves a query that chose for itself alone', () => {
  expect(queryClient.defaultQueryOptions({ queryKey: ['a'], networkMode: 'offlineFirst' }).networkMode).toBe('offlineFirst');
  expect(queryClient.defaultQueryOptions({ queryKey: ['a'] })).toMatchObject({ networkMode: 'always', refetchOnReconnect: true });
});
