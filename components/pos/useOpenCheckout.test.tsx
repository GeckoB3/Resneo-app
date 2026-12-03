/**
 * Check out on a booking whose open sale was brought into line with the booking (3 Dec 2026): the
 * note is handed to the sale screen, which shows it once.
 */
import { act, renderHook } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockToast = { success: jest.fn(), info: jest.fn(), error: jest.fn() };
const mockMutateAsync = jest.fn();

jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn() }) }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
jest.mock('@/lib/queries/usePos', () => ({ useStartSale: () => ({ mutateAsync: mockMutateAsync }) }));

import { useOpenCheckout } from '@/components/pos/useOpenCheckout';
import { takeBookingChanges } from '@/lib/pos/booking-changes-store';

const sale = { id: 'sale-1' };

beforeEach(() => jest.clearAllMocks());

it('opens the sale and leaves the note for the sale screen, once', async () => {
  const changes = { updated: ['Hair Up: Option 1 added, Option 2 removed.'], check: [] };
  mockMutateAsync.mockResolvedValue({ sale, bookingChanges: changes });
  const { result } = await renderHook(() => useOpenCheckout());
  await act(async () => {
    await result.current.open({ bookingId: 'b-1' });
  });
  expect(mockPush).toHaveBeenCalledWith('/checkout/sale-1');
  expect(takeBookingChanges('sale-1')).toEqual(changes);
  expect(takeBookingChanges('sale-1')).toBeNull();
});

it('leaves nothing when nothing changed', async () => {
  mockMutateAsync.mockResolvedValue({ sale, bookingChanges: null });
  const { result } = await renderHook(() => useOpenCheckout());
  await act(async () => {
    await result.current.open({ bookingId: 'b-1' });
  });
  expect(takeBookingChanges('sale-1')).toBeNull();
});
