/** Pull to refresh on a booking (AP-10): the detail (with its timeline) and the rest of its visit. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useBookingDetailRefresh } from '@/components/bookings/detail/useBookingDetailRefresh';
import { queryKeys } from '@/lib/queries/keys';

it('reads the booking and its visit again, showing the spinner only for the pull', async () => {
  const queryClient = new QueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  let resolve: () => void = () => undefined;
  const refetch = jest.fn(() => new Promise<void>((r) => (resolve = r)));
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = await renderHook(() => useBookingDetailRefresh(refetch), { wrapper });
  expect(result.current.refreshing).toBe(false);
  await act(async () => {
    result.current.onRefresh();
  });
  expect(refetch).toHaveBeenCalledTimes(1);
  expect(result.current.refreshing).toBe(true);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: [...queryKeys.bookings.all(), 'groupVisit'] });
  await act(async () => {
    resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(result.current.refreshing).toBe(false);
});
