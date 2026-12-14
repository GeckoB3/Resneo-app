/**
 * Booking settings, "Close your booking page" (web Settings, Booking settings, 14 Dec 2026): closing
 * asks first, then saves `booking_page_closed: true`; opening saves at once; a refusal puts the
 * switch back and says the server's words; a business live in a collective cannot close.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ApiError } from '@/lib/api/client';
import {
  BOOKING_PAGE_CLOSED_CONFIRM_LABEL,
  BOOKING_PAGE_CLOSED_IN_COLLECTIVE_MESSAGE,
  BOOKING_PAGE_CLOSED_SAVED_OFF,
  BOOKING_PAGE_CLOSED_SAVED_ON,
  BOOKING_PAGE_CLOSED_SELF_RESCHEDULE_OFF,
  BOOKING_PAGE_CLOSED_SETTING_TITLE,
} from '@/lib/booking/booking-page-closed-copy';
import { BookingPageClosedCard } from './BookingPageClosedCard';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/components/ui/Sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
const mockUpdateVenue = jest.fn();
jest.mock('@/lib/queries/useVenueSettings', () => ({
  useUpdateVenue: () => ({ mutateAsync: mockUpdateVenue, isPending: false }),
}));

async function toggle(value: boolean) {
  await act(async () => {
    fireEvent(screen.getByLabelText(BOOKING_PAGE_CLOSED_SETTING_TITLE), 'valueChange', value);
  });
}

beforeEach(() => {
  mockUpdateVenue.mockReset();
  mockToast.success.mockClear();
  mockToast.error.mockClear();
});

it('asks before closing, then saves the setting', async () => {
  mockUpdateVenue.mockResolvedValue({});
  await render(<BookingPageClosedCard closed={false} inLiveCollective={false} selfRescheduleOn />);
  await toggle(true);
  expect(mockUpdateVenue).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.press(screen.getByText(BOOKING_PAGE_CLOSED_CONFIRM_LABEL));
  });
  expect(mockUpdateVenue).toHaveBeenCalledWith({ booking_page_closed: true });
  expect(mockToast.success).toHaveBeenCalledWith(BOOKING_PAGE_CLOSED_SAVED_ON);
});

it('opens a closed page at once', async () => {
  mockUpdateVenue.mockResolvedValue({});
  await render(<BookingPageClosedCard closed inLiveCollective={false} selfRescheduleOn />);
  await toggle(false);
  expect(mockUpdateVenue).toHaveBeenCalledWith({ booking_page_closed: false });
  expect(mockToast.success).toHaveBeenCalledWith(BOOKING_PAGE_CLOSED_SAVED_OFF);
});

it('puts the switch back and shows the server’s words when the save is refused', async () => {
  mockUpdateVenue.mockRejectedValue(new ApiError('Changes are paused while your bill is overdue.', 403));
  await render(<BookingPageClosedCard closed inLiveCollective={false} selfRescheduleOn />);
  await toggle(false);
  expect(screen.getByLabelText(BOOKING_PAGE_CLOSED_SETTING_TITLE).props.value).toBe(true);
  expect(screen.getByText('Changes are paused while your bill is overdue.')).toBeTruthy();
});

it('cannot close while live in a collective, and says why', async () => {
  await render(<BookingPageClosedCard closed={false} inLiveCollective selfRescheduleOn />);
  expect(screen.getByLabelText(BOOKING_PAGE_CLOSED_SETTING_TITLE).props.disabled).toBe(true);
  expect(screen.getByText(BOOKING_PAGE_CLOSED_IN_COLLECTIVE_MESSAGE)).toBeTruthy();
});

it('says clients can only cancel while Client self-reschedule is off', async () => {
  await render(<BookingPageClosedCard closed inLiveCollective={false} selfRescheduleOn={false} />);
  expect(screen.getByText(BOOKING_PAGE_CLOSED_SELF_RESCHEDULE_OFF)).toBeTruthy();
});
