/**
 * "Who cancelled?" on a linked business's booking (web R1125-F4), as on the booking screen: after
 * "Cancel booking" is confirmed the app asks the server; when it says so, the question appears with
 * its words, and the answer goes on the PATCH as `cancelled_by`. Otherwise the cancel is as before.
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
const mockMutate = jest.fn();
jest.mock('@/lib/queries/useLinkedCalendar', () => ({
  pingLinkedBookingView: jest.fn(),
  useUpdateLinkedBooking: () => ({ mutate: mockMutate, isPending: false }),
}));
let mockAnswer: { asks: boolean; message: string | null } | null = null;
const mockAskedIds: string[][] = [];
jest.mock('@/lib/queries/useCancelQuestion', () => ({
  useCancelAsksWho: () => async (ids: string[]) => {
    mockAskedIds.push([...ids]);
    return mockAnswer;
  },
}));

import { LinkedBookingDetailSheet } from '@/components/linked/LinkedBookingDetailSheet';
import type { LinkedBooking, LinkedVenueCalendar } from '@/types/linked-venues';

const DEPOSIT_WORDS =
  'This is inside the cancellation notice. If the client cancelled, their deposit is kept under your cancellation policy. If you cancelled, the deposit is refunded in full.';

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

async function cancelThroughConfirm() {
  await render(<LinkedBookingDetailSheet venue={venue} booking={booking} visible onClose={jest.fn()} />);
  await press('Cancel booking');
  await press('Confirm cancel');
}

beforeEach(() => {
  mockMutate.mockClear();
  mockAskedIds.length = 0;
  mockAnswer = null;
});

describe('LinkedBookingDetailSheet: "Who cancelled?"', () => {
  it('asks nothing when the server says no: the cancel is sent as before', async () => {
    mockAnswer = { asks: false, message: null };
    await cancelThroughConfirm();
    expect(mockAskedIds).toEqual([['b1']]);
    expect(screen.queryByText('Who cancelled?')).toBeNull();
    expect(mockMutate).toHaveBeenCalledWith({ bookingId: 'b1', changes: { status: 'Cancelled' } }, expect.anything());
  });

  it('a failed call asks nothing either (a list row has no answer of its own)', async () => {
    mockAnswer = null;
    await cancelThroughConfirm();
    expect(screen.queryByText('Who cancelled?')).toBeNull();
    expect(mockMutate).toHaveBeenCalledWith({ bookingId: 'b1', changes: { status: 'Cancelled' } }, expect.anything());
  });

  it('asks with the server words when it says so, and "We did" sends cancelled_by business', async () => {
    mockAnswer = { asks: true, message: DEPOSIT_WORDS };
    await cancelThroughConfirm();
    expect(screen.getByText('Who cancelled?')).toBeTruthy();
    expect(screen.getByText(DEPOSIT_WORDS)).toBeTruthy();
    expect(mockMutate).not.toHaveBeenCalled();
    await press('We did');
    expect(mockMutate).toHaveBeenCalledWith(
      { bookingId: 'b1', changes: { status: 'Cancelled' }, cancelled_by: 'business' },
      expect.anything(),
    );
  });

  it('"The client" sends cancelled_by client; "Go back" sends nothing', async () => {
    mockAnswer = { asks: true, message: DEPOSIT_WORDS };
    await cancelThroughConfirm();
    await press('Go back');
    expect(mockMutate).not.toHaveBeenCalled();
    expect(screen.queryByText('Who cancelled?')).toBeNull();
    await press('Cancel booking');
    await press('Confirm cancel');
    await press('The client');
    expect(mockMutate).toHaveBeenCalledWith(
      { bookingId: 'b1', changes: { status: 'Cancelled' }, cancelled_by: 'client' },
      expect.anything(),
    );
  });
});
