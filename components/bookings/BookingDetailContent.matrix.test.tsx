/**
 * Characterisation matrix for the booking detail panel (codebase health plan 5.4). Before the panel
 * is split into a view model and its hero, status and payments cards, this pins what it shows for a
 * spread of status, booking kind, linked grant, diary lock, hidden contacts and money states: the
 * text, the testIDs and the accessibility labels of the whole tree with every card expanded, and the
 * props the stubbed children (the visit summary and the price summary) were handed.
 *
 * A changed snapshot after a refactor means the panel now shows something else: read the diff.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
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
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
// The venue's today is the booking's own day unless a test says otherwise: Arrived and Start are for it.
let mockToday = '2026-01-10';
jest.mock('@/lib/dates/use-venue-today', () => ({ useVenueToday: () => mockToday }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, track: jest.fn() }));
jest.mock('@/lib/rebook-bootstrap', () => ({ writeRebookBootstrap: jest.fn(() => Promise.resolve()) }));

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
let mockVenue: Record<string, unknown> = {};
let mockFeatureFlags: unknown = null;
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, featureFlags: mockFeatureFlags }),
}));
jest.mock('@/lib/queries/useBookingMutations', () => ({
  useDeleteBooking: () => ({ mutate: jest.fn(), isPending: false }),
  useResendConfirmation: () => ({ mutate: jest.fn(), isPending: false }),
  useSetBookingAttendance: () => ({ mutate: jest.fn(), isPending: false }),
  useSendBookingMessage: () => ({ mutate: jest.fn(), isPending: false }),
  useSendDepositPaymentLinkById: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('@/lib/queries/useGuestDetail', () => ({ useGuestDetail: () => ({ data: undefined, isLoading: false }) }));
jest.mock('@/lib/queries/useGroupVisit', () => ({ useGroupVisitBookings: () => ({ data: undefined }) }));
jest.mock('@/lib/queries/useLinkedGuestHistory', () => ({ useLinkedGuestHistory: () => ({ data: undefined }) }));
jest.mock('@/lib/queries/useServicesManage', () => ({ useManagedServices: () => ({ data: undefined }) }));
jest.mock('@/lib/payments/usePendingCardClock', () => ({ usePendingCardClock: () => Date.now() }));

// Stubs that print the props worth pinning, so the snapshot shows what each child was handed.
jest.mock('@/components/bookings/VisitSummary', () => {
  const { Text: RNText } = require('react-native');
  return {
    VisitSummary: (p: Record<string, unknown>) => (
      <RNText>
        {`VisitSummary ${JSON.stringify({
          headerStatus: p.headerStatus,
          isTable: p.isTable,
          dateLabel: p.dateLabel,
          timeLabel: p.timeLabel,
          durationMinutes: p.durationMinutes,
          serviceName: p.serviceName,
          practitionerName: p.practitionerName,
          badges: p.badges,
          canChangeServiceStatus: p.canChangeServiceStatus,
          canChangeRow: typeof p.canChangeRow,
          visitLoading: p.visitLoading,
        })}`}
      </RNText>
    ),
  };
});
jest.mock('@/components/bookings/BookingPriceSummary', () => {
  const { Text: RNText } = require('react-native');
  return {
    BookingPriceSummary: (p: Record<string, unknown>) => (
      <RNText>{`BookingPriceSummary ${JSON.stringify({ rows: p.rows, currency: p.currency })}`}</RNText>
    ),
  };
});
jest.mock('@/components/bookings/BookingNotesSection', () => {
  const { Text: RNText } = require('react-native');
  return {
    BookingNotesSection: (p: Record<string, unknown>) => (
      <RNText>
        {`BookingNotesSection ${JSON.stringify({
          isTable: p.isTable,
          readOnly: p.readOnly,
          customerReadOnly: p.customerReadOnly,
          bookingReadOnly: p.bookingReadOnly,
        })}`}
      </RNText>
    ),
  };
});
jest.mock('@/components/clients/DocumentsSection', () => {
  const { Text: RNText } = require('react-native');
  return {
    DocumentsSection: (p: Record<string, unknown>) => (
      <RNText>{`DocumentsSection ${JSON.stringify({ readOnly: p.readOnly, canDelete: p.canDelete, ownerVenueId: p.ownerVenueId })}`}</RNText>
    ),
  };
});
jest.mock('@/components/bookings/MessageGuestSection', () => {
  const { Text: RNText } = require('react-native');
  return {
    MessageGuestSection: (p: Record<string, unknown>) => (
      <RNText>{`MessageGuestSection ${JSON.stringify({ readOnly: p.readOnly })}`}</RNText>
    ),
  };
});
jest.mock('@/components/linked/LinkedComplianceSection', () => {
  const { Text: RNText } = require('react-native');
  return { LinkedComplianceSection: () => <RNText>LinkedComplianceSection</RNText> };
});
jest.mock('@/components/bookings/detail/CashDepositPanel', () => {
  const { Text: RNText } = require('react-native');
  return { CashDepositPanel: () => <RNText>CashDepositPanel</RNText> };
});
jest.mock('@/components/treatment-records/ClientAlertsStrip', () => {
  const { Text: RNText } = require('react-native');
  return { ClientAlertsStrip: () => <RNText>ClientAlertsStrip</RNText> };
});
jest.mock('@/components/bookings/TreatmentRecordCard', () => {
  const { Text: RNText } = require('react-native');
  return {
    TreatmentRecordCard: (p: Record<string, unknown>) => (
      <RNText>{`TreatmentRecordCard ${JSON.stringify({ linked: p.linked })}`}</RNText>
    ),
  };
});
jest.mock('@/components/treatment-records/TreatmentRecordsOfferCard', () => {
  const { Text: RNText } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    TreatmentRecordsOfferCard: (p: { offer: string }) => <RNText>{`TreatmentRecordsOfferCard ${p.offer}`}</RNText>,
  };
});
jest.mock('@/components/bookings/BookingPaymentHistory', () => ({ BookingPaymentHistory: () => null }));
jest.mock('@/components/bookings/ComplianceCard', () => {
  const { Text: RNText } = require('react-native');
  return { ComplianceCard: () => <RNText>ComplianceCard</RNText> };
});
jest.mock('@/components/bookings/DepositSheet', () => ({ DepositSheet: () => null }));
jest.mock('@/components/bookings/TakePaymentSheet', () => ({ TakePaymentSheet: () => null }));
jest.mock('@/components/bookings/GroupVisitCards', () => ({ GroupVisitCards: () => null }));
jest.mock('@/components/bookings/ModifyBookingSheet', () => ({ ModifyBookingSheet: () => null }));
jest.mock('@/components/calendar/RescheduleSheet', () => ({ RescheduleSheet: () => null }));
jest.mock('@/components/bookings/ClassSessionMoveSheet', () => ({ ClassSessionMoveSheet: () => null }));
jest.mock('@/components/bookings/ResourceMoveSheet', () => ({ ResourceMoveSheet: () => null }));
jest.mock('@/components/pos/PosCheckoutButton', () => {
  const { Text: RNText } = require('react-native');
  return { PosCheckoutButton: () => <RNText>PosCheckoutButton</RNText> };
});
jest.mock('@/components/retail/UseStockButton', () => ({ UseStockButton: () => null }));
jest.mock('@/components/bookings/AcceptUnpaidSheet', () => ({
  useAcceptUnpaidGuard: () => ({ intercept: () => false, sheet: null }),
}));

import { BookingDetailContent } from '@/components/bookings/BookingDetailContent';
import { ViewerAccessProvider } from '@/providers/ViewerAccessProvider';
import type { LinkedBookingContext } from '@/lib/linked/linked-detail-policy';
import type { ViewerAccess } from '@/lib/roles/roles';
import type { BookingDetail } from '@/types/booking-detail';

const OPEN: ViewerAccess = { canSeeClientContact: true, canExportClients: true, otherDiaries: 'book' };
const VIEW_ONLY: ViewerAccess = { ...OPEN, otherDiaries: 'view', ownCalendarIds: ['cal_mine'] };
const CONTACT_HIDDEN: ViewerAccess = { ...OPEN, canSeeClientContact: false };

const STATUSES = ['Pending', 'Booked', 'Confirmed', 'Seated', 'Completed', 'Cancelled', 'No-Show'] as const;

const KINDS: Record<string, Partial<BookingDetail>> = {
  appointment: { appointment_service_id: 's_1', calendar_id: 'cal_1', inferred_booking_model: 'unified_scheduling' },
  class: { class_instance_id: 'ci_1', inferred_booking_model: 'class_session' },
  event: { experience_event_id: 'ev_1', inferred_booking_model: 'event_ticket' },
  resource: { resource_id: 'r_1', calendar_id: 'r_1', inferred_booking_model: 'resource_booking' },
  table: {
    inferred_booking_model: 'table_reservation',
    booking_model: 'table_reservation',
    appointment_service_id: null,
    calendar_id: null,
    party_size: 4,
    occasion: 'Birthday',
    table_assignments: [{ id: 't_1', name: 'T4' }],
    area_name: 'Terrace',
  } as Partial<BookingDetail>,
};

const LINKS: Record<string, LinkedBookingContext> = {
  view: { act: 'none', venueId: 'v_partner', venueName: 'Partner Studio', pii: true },
  edit: { act: 'edit_existing', venueId: 'v_partner', venueName: 'Partner Studio', pii: true },
  full: { act: 'create_edit_cancel', venueId: 'v_partner', venueName: 'Partner Studio', pii: true },
};

function makeBooking(overrides: Partial<BookingDetail> = {}): BookingDetail {
  return {
    id: 'bk_12345678abcd',
    status: 'Booked',
    // Long past: the no-show grace is over and no clock decides what shows.
    booking_date: '2026-01-10',
    booking_time: '10:00:00',
    booking_end_time: '11:00:00',
    party_size: 1,
    guest_id: 'g_1',
    guest: {
      id: 'g_1',
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@example.com',
      phone: '+447700900123',
      visit_count: 3,
    },
    calendar_id: 'cal_1',
    appointment_service_id: 's_1',
    service_name_snapshot: 'Cut and finish',
    practitioner_name: 'Sam',
    booking_model: 'unified_scheduling',
    source: 'staff',
    communications: [],
    ...overrides,
  } as BookingDetail;
}

/** Every string, testID and accessibility label in the tree, in document order. */
function fingerprint(): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (node == null) return;
    if (typeof node === 'string') {
      out.push(node);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const el = node as { type: string; props: Record<string, unknown>; children: unknown[] | null };
    if (el.props?.testID) out.push(`#${String(el.props.testID)}`);
    if (el.props?.accessibilityLabel) out.push(`[${String(el.props.accessibilityLabel)}]`);
    if (el.type === 'Text' && Array.isArray(el.children) && el.children.every((c) => typeof c === 'string')) {
      out.push(el.children.join(''));
      return;
    }
    (el.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return out;
}

async function expandAll() {
  // Open every collapsed card once (Client history is lazy and stays shut: its body has its own suite).
  for (let guard = 0; guard < 12; guard += 1) {
    const closed = screen
      .queryAllByRole('button')
      .filter(
        (b) =>
          b.props.accessibilityState?.expanded === false && b.props.accessibilityLabel !== 'Client history',
      );
    if (closed.length === 0) return;
    await act(async () => {
      fireEvent.press(closed[0]);
    });
  }
}

async function shot(
  booking: BookingDetail,
  opts: { access?: ViewerAccess; linked?: LinkedBookingContext | null; isAdmin?: boolean } = {},
) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ViewerAccessProvider value={opts.access ?? OPEN}>{children}</ViewerAccessProvider>
  );
  await render(
    <BookingDetailContent
      booking={booking}
      isAppointmentVenue
      isAdmin={opts.isAdmin ?? true}
      linked={opts.linked ?? null}
      onStatusChange={jest.fn()}
    />,
    { wrapper },
  );
  await expandAll();
  return fingerprint();
}

beforeEach(() => {
  mockVenue = { timezone: 'Europe/London', currency: 'GBP', in_person_payments_enabled: true };
  mockFeatureFlags = null;
});

describe('booking detail matrix: status by kind', () => {
  for (const status of STATUSES) {
    for (const [kind, fields] of Object.entries(KINDS)) {
      it(`${status} ${kind}`, async () => {
        expect(await shot(makeBooking({ status, ...fields }))).toMatchSnapshot();
      });
    }
  }
});

describe('booking detail matrix: status by linked grant', () => {
  for (const status of STATUSES) {
    for (const [grant, link] of Object.entries(LINKS)) {
      it(`${status} linked ${grant}`, async () => {
        expect(await shot(makeBooking({ status }), { linked: link })).toMatchSnapshot();
      });
    }
  }
  it('collective member booking, from the booking own viewer_link', async () => {
    const booking = makeBooking({
      viewer_link: {
        venue_id: 'v_partner',
        venue_name: 'Partner Studio',
        act: 'edit_existing',
        pii: true,
        in_collective: true,
      },
    } as Partial<BookingDetail>);
    expect(await shot(booking)).toMatchSnapshot();
  });
});

describe('booking detail matrix: diary lock and hidden contacts', () => {
  for (const status of STATUSES) {
    it(`${status} on someone else's calendar, view only`, async () => {
      expect(await shot(makeBooking({ status, calendar_id: 'cal_theirs' }), { access: VIEW_ONLY })).toMatchSnapshot();
    });
    it(`${status} on my own calendar, view only`, async () => {
      expect(await shot(makeBooking({ status, calendar_id: 'cal_mine' }), { access: VIEW_ONLY })).toMatchSnapshot();
    });
    it(`${status} with client contacts hidden`, async () => {
      expect(await shot(makeBooking({ status }), { access: CONTACT_HIDDEN })).toMatchSnapshot();
    });
  }
  it('contacts hidden by the response itself', async () => {
    expect(
      await shot(makeBooking({ contacts_hidden: true, guest: { id: 'g_1', first_name: 'Ada', last_name: 'L', email: null, phone: null } } as Partial<BookingDetail>)),
    ).toMatchSnapshot();
  });
  it('diary locked and linked edit grant together', async () => {
    expect(
      await shot(makeBooking({ calendar_id: 'cal_theirs' }), { access: VIEW_ONLY, linked: LINKS.edit }),
    ).toMatchSnapshot();
  });
});

describe('booking detail matrix: money states', () => {
  const MONEY: Record<string, Partial<BookingDetail>> = {
    'deposit pending': { deposit_amount_pence: 2000, deposit_status: 'Pending' },
    'deposit paid': { deposit_amount_pence: 2000, deposit_status: 'Paid' },
    'deposit not required': { deposit_status: 'Not Required' },
    'paid in person': {
      payment_state: 'paid',
      amount_paid_pence: 4500,
      balance_due_pence: 0,
      payments: [
        { id: 'p_1', amount_pence: 4500, status: 'succeeded', method: 'cash', created_at: '2026-01-10T10:30:00Z' },
      ],
    } as Partial<BookingDetail>,
    'balance due': { payment_state: 'unpaid', balance_due_pence: 4500, booking_total_price_pence: 4500 } as Partial<BookingDetail>,
    'cancelled with paid deposit': { status: 'Cancelled', deposit_amount_pence: 2000, deposit_status: 'Paid' },
    'cancelled with cash deposit': {
      status: 'Cancelled',
      deposit_amount_pence: 2000,
      deposit_status: 'Paid',
      deposit_taken_in_cash: true,
    } as Partial<BookingDetail>,
    'cancelled not deletable': { status: 'Cancelled', can_delete: false } as Partial<BookingDetail>,
  };
  for (const [name, fields] of Object.entries(MONEY)) {
    it(name, async () => {
      expect(await shot(makeBooking(fields))).toMatchSnapshot();
    });
    it(`${name}, not admin`, async () => {
      expect(await shot(makeBooking(fields), { isAdmin: false })).toMatchSnapshot();
    });
  }
  it('compliance and treatment records on', async () => {
    mockFeatureFlags = { resolved: { compliance_records_enabled: true, treatment_records_enabled: true } };
    mockVenue = { ...mockVenue, treatment_records_access: true };
    expect(await shot(makeBooking())).toMatchSnapshot();
  });
  it('treatment records off: the card offers the switch at our own venue only (web plan Appendix G)', async () => {
    mockFeatureFlags = { resolved: { treatment_records_enabled: false } };
    mockVenue = { ...mockVenue, treatment_records_offer: 'switch_on' };
    expect(await shot(makeBooking())).toContain('TreatmentRecordsOfferCard switch_on');
  });
  it('treatment records off: no offer on a linked venue’s booking', async () => {
    mockFeatureFlags = { resolved: { treatment_records_enabled: false } };
    mockVenue = { ...mockVenue, treatment_records_offer: 'switch_on' };
    const linkedShot = await shot(makeBooking({ calendar_id: 'cal_theirs' }), { linked: LINKS.full });
    expect(linkedShot.some((line) => line.includes('TreatmentRecordsOfferCard'))).toBe(false);
  });
  it('Checkout business with money owed', async () => {
    mockVenue = { ...mockVenue, feature_flags: { resolved: { pos_enabled: true } } };
    expect(await shot(makeBooking({ status: 'Seated', balance_due_pence: 4500 }))).toMatchSnapshot();
  });
});
