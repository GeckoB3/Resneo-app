/**
 * A partner's cancel of a booking whose deposit was paid in cash (web QA PAY-A-F17, R1125-F4): the
 * owning business holds the cash, so the sheet asks whether it was given back or is kept, only when
 * the cancel's answer carries `cash_deposit_to_settle`, and either answer goes to the deposit route.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/components/ui/Sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});
jest.mock('@/components/ui/ConfirmSheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ConfirmSheet: ({ visible, onConfirm }: { visible: boolean; onConfirm: () => void }) =>
      visible ? React.createElement(Pressable, { onPress: onConfirm }, React.createElement(Text, null, 'Confirm cancel')) : null,
  };
});
jest.mock('@/components/linked/LinkedComplianceSection', () => ({ LinkedComplianceSection: () => null }));
jest.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }),
}));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, track: jest.fn() }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));
let mockCancelAnswer: Record<string, unknown> = { booking: {} };
jest.mock('@/lib/queries/useLinkedCalendar', () => ({
  pingLinkedBookingView: jest.fn(),
  useUpdateLinkedBooking: () => ({
    mutate: (_input: unknown, opts: { onSuccess?: (data: unknown) => void }) => opts.onSuccess?.(mockCancelAnswer),
    isPending: false,
  }),
}));
jest.mock('@/lib/queries/useCancelQuestion', () => ({
  useCancelAsksWho: () => async () => ({ asks: false, message: null }),
}));
const mockApiFetch = jest.fn(async (..._args: unknown[]) => ({ success: true }));
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

import { LinkedBookingDetailSheet } from '@/components/linked/LinkedBookingDetailSheet';
import type { LinkedBooking, LinkedVenueCalendar } from '@/types/linked-venues';

const PROMPT =
  'Ada Lovelace paid the £10.00 deposit to Partner in cash, and Partner holds it. The booking is cancelled, so say whether the cash goes back to the client or Partner keeps it.';

const venue = {
  venueId: 'v2',
  venueName: 'Partner',
  linkId: 'l1',
  visibility: 'full_details',
  action: 'create_edit_cancel',
  pii: true,
  practitioners: [],
  services: [],
  resources: [],
  bookings: [],
} as unknown as LinkedVenueCalendar;

const booking = {
  id: 'b1',
  bookingDate: '2030-01-10',
  bookingTime: '10:00',
  status: 'Booked',
  guestName: 'Ada Lovelace',
  editable: true,
} as LinkedBooking;

async function press(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(label));
  });
}

async function cancel() {
  const onClose = jest.fn();
  await render(<LinkedBookingDetailSheet venue={venue} booking={booking} visible onClose={onClose} />);
  await press('Cancel booking');
  await press('Confirm cancel');
  return onClose;
}

beforeEach(() => {
  mockApiFetch.mockClear();
  mockCancelAnswer = { booking: {} };
});

describe('LinkedBookingDetailSheet: a cash deposit after the cancel', () => {
  it('closes as before when the answer carries no cash deposit', async () => {
    const onClose = await cancel();
    expect(screen.queryByTestId('cash-deposit-to-settle')).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });

  it('asks, naming the business that holds it; "Keep it" goes to the deposit route', async () => {
    mockCancelAnswer = { booking: {}, cash_deposit_to_settle: { amount_pence: 1000, booking_ids: ['b1'], currency: 'GBP' } };
    const onClose = await cancel();
    expect(screen.getByText(PROMPT)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    await press('Keep it');
    expect(mockApiFetch).toHaveBeenCalledWith('/api/venue/bookings/b1/deposit', {
      accessToken: 'token',
      method: 'POST',
      body: JSON.stringify({ action: 'keep_deposit' }),
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('"Give back cash" asks first, then records it as given back', async () => {
    mockCancelAnswer = { booking: {}, cash_deposit_to_settle: { amount_pence: 1000, booking_ids: ['b1'], currency: 'GBP' } };
    await cancel();
    await press('Give back £10.00 cash');
    expect(mockApiFetch).not.toHaveBeenCalled();
    // The ConfirmSheet stand-in above answers with its one button.
    await press('Confirm cancel');
    expect(mockApiFetch).toHaveBeenCalledWith('/api/venue/bookings/b1/deposit', {
      accessToken: 'token',
      method: 'POST',
      body: JSON.stringify({ action: 'refund_cash' }),
    });
  });
});
