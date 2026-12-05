/**
 * The booking detail's money (codebase health plan §2.5): with the server's `money_display` block
 * the badge, the payments header, the price lines, the Payment/Deposit word and the currency are
 * the server's; without it (an older server) they are worked out here as before.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

jest.mock('@/lib/queries/useVisitPartnerLines', () => ({ useVisitPartnerLines: () => new Map() }));
jest.mock('@/lib/queries/useCommunications', () => ({ useCommunicationPolicies: () => ({ data: undefined }) }));
jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(() => Promise.resolve()),
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: jest.fn() }) }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, track: jest.fn() }));
const mockWriteRebook = jest.fn((_payload: unknown) => Promise.resolve());
jest.mock('@/lib/rebook-bootstrap', () => ({
  writeRebookBootstrap: (payload: unknown) => mockWriteRebook(payload),
}));

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({
    venue: { timezone: 'Europe/London', currency: 'GBP', current_user_role: 'staff' },
    featureFlags: null,
  }),
}));
jest.mock('@/lib/queries/useBookingMutations', () => ({
  useDeleteBooking: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useResendConfirmation: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useSetBookingAttendance: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useSendBookingMessage: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useSendDepositPaymentLinkById: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('@/lib/queries/useGuestDetail', () => ({ useGuestDetail: () => ({ data: undefined, isLoading: false }) }));
jest.mock('@/lib/queries/useGroupVisit', () => ({ useGroupVisitBookings: () => ({ data: undefined }) }));
jest.mock('@/lib/queries/useLinkedGuestHistory', () => ({ useLinkedGuestHistory: () => ({ data: undefined }) }));
jest.mock('@/lib/queries/useServicesManage', () => ({ useManagedServices: () => ({ data: undefined }) }));
jest.mock('@/lib/payments/usePendingCardClock', () => ({ usePendingCardClock: () => Date.now() }));

// The heavy children have suites of their own; here they render nothing.
jest.mock('@/components/bookings/BookingNotesSection', () => ({ BookingNotesSection: () => null }));
jest.mock('@/components/bookings/BookingPaymentHistory', () => ({ BookingPaymentHistory: () => null }));
const mockPriceProps: { rows: { key: string; label: string; pence: number | null }[]; currency?: string | null }[] = [];
jest.mock('@/components/bookings/BookingPriceSummary', () => ({
  BookingPriceSummary: (props: { rows: { key: string; label: string; pence: number | null }[]; currency?: string | null }) => {
    mockPriceProps.push(props);
    return null;
  },
}));
jest.mock('@/components/bookings/ComplianceCard', () => ({ ComplianceCard: () => null }));
/** The card sheet, standing in: records the target it was opened with, and offers "Add card now". */
const mockDepositTargets: unknown[] = [];
jest.mock('@/components/bookings/DepositSheet', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    DepositSheet: ({ target, onAddCard }: { target: unknown; onAddCard?: () => void }) => {
      if (!target) return null;
      mockDepositTargets.push(target);
      return React.createElement(Text, { onPress: onAddCard }, 'open card sheet');
    },
  };
});
jest.mock('@/components/bookings/BookingAddCardSheet', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    BookingAddCardSheet: (props: { guestId: string; bookingId: string; hasContact: boolean }) =>
      React.createElement(Text, null, `desk screen for ${props.guestId} ${props.bookingId} ${props.hasContact}`),
  };
});
jest.mock('@/components/bookings/TakePaymentSheet', () => ({ TakePaymentSheet: () => null }));
jest.mock('@/components/bookings/GroupVisitCards', () => ({ GroupVisitCards: () => null }));
const mockBadges: { label: string; tone: string }[][] = [];
jest.mock('@/components/bookings/VisitSummary', () => ({
  VisitSummary: ({ badges }: { badges: { label: string; tone: string }[] }) => {
    mockBadges.push(badges);
    return null;
  },
}));
jest.mock('@/components/bookings/ModifyBookingSheet', () => ({ ModifyBookingSheet: () => null }));
jest.mock('@/components/calendar/RescheduleSheet', () => ({ RescheduleSheet: () => null }));
jest.mock('@/components/bookings/ClassSessionMoveSheet', () => ({ ClassSessionMoveSheet: () => null }));
jest.mock('@/components/bookings/ResourceMoveSheet', () => ({ ResourceMoveSheet: () => null }));
jest.mock('@/components/clients/DocumentsSection', () => ({ DocumentsSection: () => null }));
jest.mock('@/components/linked/LinkedComplianceSection', () => ({ LinkedComplianceSection: () => null }));
jest.mock('@/components/pos/PosCheckoutButton', () => ({ PosCheckoutButton: () => null }));
jest.mock('@/components/retail/UseStockButton', () => ({ UseStockButton: () => null }));
jest.mock('@/components/bookings/AcceptUnpaidSheet', () => ({
  useAcceptUnpaidGuard: () => ({ intercept: () => false, sheet: null }),
}));

import { BookingDetailContent } from '@/components/bookings/BookingDetailContent';
import { ViewerAccessProvider } from '@/providers/ViewerAccessProvider';
import type { ViewerAccess } from '@/lib/roles/roles';
import type { BookingDetail, MoneyDisplay } from '@/types/booking-detail';

const FULL: ViewerAccess = { canSeeClientContact: true, canExportClients: true, otherDiaries: 'book' };

function makeBooking(overrides: Partial<BookingDetail> = {}): BookingDetail {
  return {
    id: 'bk_1',
    status: 'Booked',
    booking_date: '2030-01-10',
    booking_time: '10:00',
    party_size: 1,
    guest_id: 'g_1',
    guest: { id: 'g_1', first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com', phone: '+447700900123' },
    practitioner_id: 'p_1',
    appointment_service_id: 's_1',
    booking_model: 'unified_scheduling',
    communications: [],
    deposit_status: 'Pending',
    deposit_amount_pence: 2000,
    service_variant_name: 'Cut',
    service_variant_price_pence: 5000,
    balance_due_pence: 5000,
    ...overrides,
  } as BookingDetail;
}

const serverBlock = (over: Partial<MoneyDisplay> = {}): MoneyDisplay => ({
  v: 1,
  currency: 'EUR',
  word: 'payment',
  paid_in_full: false,
  owes_capture: true,
  deposit_failed: false,
  owes_nothing: false,
  card_state: null,
  badge: { text: 'Payment due {amount}', pence: 2000, tone: 'warning' },
  total_pence: 5000,
  visit_total_pence: null,
  paid_pence: 0,
  online_paid_pence: null,
  balance_due_pence: 5000,
  header: { text: 'Payment pending', pence: null },
  lines: [{ key: 'service', kind: 'service', label: 'Cut (server)', pence: 5000, note: null, emphasis: false, indent: false }],
  ...over,
});

async function renderBooking(booking: BookingDetail) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ViewerAccessProvider value={FULL}>{children}</ViewerAccessProvider>
  );
  await render(<BookingDetailContent booking={booking} isAppointmentVenue isAdmin onStatusChange={jest.fn()} />, {
    wrapper,
  });
}

const lastBadges = () => mockBadges[mockBadges.length - 1];
const lastPrice = () => mockPriceProps[mockPriceProps.length - 1];

beforeEach(() => {
  mockBadges.length = 0;
  mockPriceProps.length = 0;
  mockDepositTargets.length = 0;
});

describe("the booking detail's money", () => {
  it("shows the server's badge, header, lines and word, in the booking's currency", async () => {
    await renderBooking(makeBooking({ money_display: serverBlock() }));
    expect(lastBadges()).toEqual([{ label: 'Payment due €20.00', tone: 'warning' }]);
    expect(screen.getByText('Payment pending')).toBeTruthy();
    expect(lastPrice().rows.map((r) => r.label)).toEqual(['Cut (server)']);
    expect(lastPrice().currency).toBe('EUR');
    await fireEvent.press(screen.getByText('Payment actions'));
    const target = mockDepositTargets[mockDepositTargets.length - 1] as { paidInFull: boolean; currency: string };
    expect(target.paidInFull).toBe(true);
    expect(target.currency).toBe('EUR');
  });

  it('works the money out here without the block, as before', async () => {
    await renderBooking(makeBooking());
    expect(lastBadges()).toEqual([{ label: 'Deposit due £20.00', tone: 'warning' }]);
    // The header names the balance due.
    expect(screen.getByText('£50.00 due')).toBeTruthy();
    expect(lastPrice().rows.map((r) => r.label)).toContain('Cut');
    expect(lastPrice().currency).toBe('GBP');
    await fireEvent.press(screen.getByText('Deposit actions'));
    expect((mockDepositTargets[mockDepositTargets.length - 1] as { paidInFull: boolean }).paidInFull).toBe(false);
  });

  it("shows a failed collection from the server once, not twice", async () => {
    await renderBooking(
      makeBooking({
        deposit_status: 'Failed',
        money_display: serverBlock({ badge: { text: 'Payment failed', pence: null, tone: 'danger' } }),
      }),
    );
    expect(lastBadges()).toEqual([{ label: 'Payment failed', tone: 'danger' }]);
  });

  it('shows "Deposit failed" without the block, as before', async () => {
    await renderBooking(makeBooking({ deposit_status: 'Failed' }));
    expect(lastBadges()).toEqual([{ label: 'Deposit failed', tone: 'danger' }]);
  });
});
