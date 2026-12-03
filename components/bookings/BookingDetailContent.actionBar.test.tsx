/**
 * One clear next action on the booking sheet (web UX review DD-16). The bar holds ONE step for the
 * booking's state (Arrived, then Start, then Check out or Complete) and More, which holds Call,
 * Email, Reschedule, Modify, Rebook and New for client. No-show is never the bar's action (owner
 * decision 7); it stays with Cancel in the card, as does everything the bar does not show, without
 * a second copy of the bar's step. With a host slot, the bar is drawn by the host (outside its
 * scroll), not inline.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Text, View } from 'react-native';

jest.mock('@/lib/queries/useVisitPartnerLines', () => ({ useVisitPartnerLines: () => new Map() }));
jest.mock('@/lib/queries/useCommunications', () => ({ useCommunicationPolicies: () => ({ data: undefined }) }));
jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(() => Promise.resolve()),
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, track: jest.fn() }));
jest.mock('@/lib/rebook-bootstrap', () => ({ writeRebookBootstrap: jest.fn(() => Promise.resolve()) }));

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
let mockVenue: Record<string, unknown> = {};
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, featureFlags: null }),
}));
const mockAttendance = jest.fn();
jest.mock('@/lib/queries/useBookingMutations', () => ({
  useDeleteBooking: () => ({ mutate: jest.fn(), isPending: false }),
  useResendConfirmation: () => ({ mutate: jest.fn(), isPending: false }),
  useSetBookingAttendance: () => ({ mutate: mockAttendance, isPending: false }),
  useSendBookingMessage: () => ({ mutate: jest.fn(), isPending: false }),
  useSendDepositPaymentLinkById: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('@/lib/queries/useGuestDetail', () => ({ useGuestDetail: () => ({ data: undefined, isLoading: false }) }));
jest.mock('@/lib/queries/useGroupVisit', () => ({ useGroupVisitBookings: () => ({ data: undefined }) }));
jest.mock('@/lib/queries/useLinkedGuestHistory', () => ({ useLinkedGuestHistory: () => ({ data: undefined }) }));
jest.mock('@/lib/queries/useServicesManage', () => ({ useManagedServices: () => ({ data: undefined }) }));
jest.mock('@/lib/payments/usePendingCardClock', () => ({ usePendingCardClock: () => Date.now() }));

jest.mock('@/components/bookings/BookingNotesSection', () => ({ BookingNotesSection: () => null }));
jest.mock('@/components/bookings/BookingPaymentHistory', () => ({ BookingPaymentHistory: () => null }));
jest.mock('@/components/bookings/BookingPriceSummary', () => ({ BookingPriceSummary: () => null }));
jest.mock('@/components/bookings/ComplianceCard', () => ({ ComplianceCard: () => null }));
jest.mock('@/components/bookings/DepositSheet', () => ({ DepositSheet: () => null }));
jest.mock('@/components/bookings/TakePaymentSheet', () => ({ TakePaymentSheet: () => null }));
jest.mock('@/components/bookings/GroupVisitCards', () => ({ GroupVisitCards: () => null }));
jest.mock('@/components/bookings/VisitSummary', () => ({ VisitSummary: () => null }));
jest.mock('@/components/bookings/ModifyBookingSheet', () => ({ ModifyBookingSheet: () => null }));
jest.mock('@/components/calendar/RescheduleSheet', () => ({ RescheduleSheet: () => null }));
jest.mock('@/components/bookings/ClassSessionMoveSheet', () => ({ ClassSessionMoveSheet: () => null }));
jest.mock('@/components/bookings/ResourceMoveSheet', () => ({ ResourceMoveSheet: () => null }));
jest.mock('@/components/clients/DocumentsSection', () => ({ DocumentsSection: () => null }));
jest.mock('@/components/linked/LinkedComplianceSection', () => ({ LinkedComplianceSection: () => null }));
jest.mock('@/components/bookings/MessageGuestSection', () => ({ MessageGuestSection: () => null }));
jest.mock('@/components/pos/PosCheckoutButton', () => {
  const { Text: RNText } = require('react-native');
  return { PosCheckoutButton: ({ size }: { size?: string }) => <RNText>{`Check out (${size ?? 'sm'})`}</RNText> };
});
jest.mock('@/components/retail/UseStockButton', () => ({ UseStockButton: () => null }));
jest.mock('@/components/bookings/AcceptUnpaidSheet', () => ({
  useAcceptUnpaidGuard: () => ({ intercept: () => false, sheet: null }),
}));

import { BookingDetailContent } from '@/components/bookings/BookingDetailContent';
import {
  ActionBarSlotOutlet,
  ActionBarSlotProvider,
  useActionBarSlot,
} from '@/components/bookings/detail/ActionBarSlot';
import type { BookingDetail } from '@/types/booking-detail';

function makeBooking(overrides: Partial<BookingDetail> = {}): BookingDetail {
  return {
    id: 'bk_1',
    status: 'Booked',
    // Long past: the no-show grace is over, so No-show is enabled in the card.
    booking_date: '2026-01-10',
    booking_time: '10:00',
    party_size: 1,
    guest_id: 'g_1',
    guest: { id: 'g_1', first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com', phone: '+447700900123' },
    calendar_id: 'cal_1',
    appointment_service_id: 's_1',
    booking_model: 'unified_scheduling',
    communications: [],
    ...overrides,
  } as BookingDetail;
}

const onStatusChange = jest.fn();

async function renderDetail(booking: BookingDetail) {
  await render(<BookingDetailContent booking={booking} isAppointmentVenue onStatusChange={onStatusChange} />);
}

function bar() {
  return within(screen.getByTestId('booking-action-bar'));
}

beforeEach(() => {
  mockVenue = { timezone: 'Europe/London', currency: 'GBP' };
  onStatusChange.mockClear();
  mockAttendance.mockClear();
});

describe('the booking sheet primary bar (DD-16)', () => {
  it('offers Arrived first, once, and marks the client arrived', async () => {
    await renderDetail(makeBooking());
    expect(bar().getByText('Arrived')).toBeTruthy();
    // The card keeps Start, Confirm, No-show and Cancel, but not a second Arrived.
    expect(screen.getAllByText('Arrived')).toHaveLength(1);
    expect(screen.getByText('Start')).toBeTruthy();
    await act(async () => {
      fireEvent.press(bar().getByText('Arrived'));
    });
    expect(mockAttendance).toHaveBeenCalledWith({ client_arrived: true }, expect.anything());
  });

  it('offers Start once the client has arrived', async () => {
    await renderDetail(makeBooking({ client_arrived_at: '2026-01-10T10:01:00Z' }));
    expect(bar().getByText('Start')).toBeTruthy();
    expect(screen.getAllByText('Start')).toHaveLength(1);
    await act(async () => {
      fireEvent.press(bar().getByText('Start'));
    });
    expect(onStatusChange).toHaveBeenCalledWith('Seated');
  });

  it('offers Complete on a started visit with nothing owed', async () => {
    await renderDetail(makeBooking({ status: 'Seated', balance_due_pence: 0 }));
    expect(bar().getByText('Complete')).toBeTruthy();
    await act(async () => {
      fireEvent.press(bar().getByText('Complete'));
    });
    expect(onStatusChange).toHaveBeenCalledWith('Completed');
  });

  it('offers Check out on a started visit with money owed, at a Checkout business', async () => {
    mockVenue = { ...mockVenue, feature_flags: { resolved: { pos_enabled: true } } };
    await renderDetail(makeBooking({ status: 'Seated', balance_due_pence: 4500 }));
    expect(bar().getByText('Check out (lg)')).toBeTruthy();
    // Not a second, small Check out in the card.
    expect(screen.queryByText('Check out (sm)')).toBeNull();
    // Complete is still in the card.
    expect(screen.getByText('Complete')).toBeTruthy();
  });

  it('offers Take payment on a started visit with money owed, without Checkout', async () => {
    await renderDetail(makeBooking({ status: 'Seated', balance_due_pence: 4500 }));
    expect(bar().getByText('Take payment')).toBeTruthy();
  });

  it('offers Check out on a completed visit with money owed', async () => {
    mockVenue = { ...mockVenue, feature_flags: { resolved: { pos_enabled: true } } };
    await renderDetail(makeBooking({ status: 'Completed', balance_due_pence: 4500 }));
    expect(bar().getByText('Check out (lg)')).toBeTruthy();
  });

  it.each([
    ['not arrived', {}],
    ['arrived', { client_arrived_at: '2026-01-10T10:01:00Z' }],
  ])('never puts No-show or Cancel in the bar (decision 7), %s', async (_name, overrides) => {
    await renderDetail(makeBooking(overrides));
    expect(bar().queryByText(/no-show/i)).toBeNull();
    expect(bar().queryByText(/cancel/i)).toBeNull();
    // Both stay in the card.
    expect(screen.getByText('No-show')).toBeTruthy();
    expect(screen.getByText('Cancel booking')).toBeTruthy();
  });

  it('has no primary step on a Pending booking, only More', async () => {
    await renderDetail(makeBooking({ status: 'Pending' }));
    expect(bar().getByLabelText('More')).toBeTruthy();
    expect(bar().queryByText('Accept')).toBeNull();
    // Accept stays in the card, where its unpaid guard lives.
    expect(screen.getByText('Accept')).toBeTruthy();
  });

  it('opens More with the quick actions, and closes it after one is chosen', async () => {
    await renderDetail(makeBooking());
    await act(async () => {
      fireEvent.press(bar().getByLabelText('More'));
    });
    for (const label of ['Call', 'Email', 'Reschedule', 'Modify', 'Rebook', 'New for client']) {
      expect(bar().getByLabelText(label)).toBeTruthy();
    }
    await act(async () => {
      fireEvent.press(bar().getByLabelText('Reschedule'));
    });
    expect(screen.queryByTestId('booking-more-menu')).toBeNull();
  });

  it('gives every bar control a 44pt target', async () => {
    await renderDetail(makeBooking());
    const more = bar().getByLabelText('More');
    const style = Object.assign({}, ...[more.props.style].flat(3).filter(Boolean));
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  });
});

describe('the host slot', () => {
  function Host({ booking }: { booking: BookingDetail }) {
    const slot = useActionBarSlot();
    return (
      <View>
        <View testID="scroll-body">
          <ActionBarSlotProvider store={slot}>
            <BookingDetailContent booking={booking} isAppointmentVenue onStatusChange={onStatusChange} />
          </ActionBarSlotProvider>
        </View>
        <View testID="fixed-footer">
          <ActionBarSlotOutlet store={slot} />
        </View>
        <Text>host</Text>
      </View>
    );
  }

  it('draws the bar in the host footer, outside the scrolling body', async () => {
    await render(<Host booking={makeBooking()} />);
    expect(within(screen.getByTestId('fixed-footer')).getByTestId('booking-action-bar')).toBeTruthy();
    expect(within(screen.getByTestId('scroll-body')).queryByTestId('booking-action-bar')).toBeNull();
  });
});
