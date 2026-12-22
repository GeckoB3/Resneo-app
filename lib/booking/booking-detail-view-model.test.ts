/**
 * The booking detail view model (codebase health plan 5.4.1): what the panel shows, from the
 * booking and the context it opened in. The panel's own matrix test pins the drawn result; these
 * pin the rules here without rendering.
 */
import { bookingDetailViewModel, type BookingDetailViewInput } from '@/lib/booking/booking-detail-view-model';
import { linkedDetailPolicy } from '@/lib/linked/linked-detail-policy';
import { diaryScopeOf, OPEN_DIARY_SCOPE } from '@/lib/roles/roles';
import type { BookingDetail } from '@/types/booking-detail';
import type { VenueBootstrap } from '@/types/venue';

function booking(overrides: Partial<BookingDetail> = {}): BookingDetail {
  return {
    id: 'bk_1',
    status: 'Booked',
    booking_date: '2026-01-10',
    booking_time: '10:00:00',
    booking_end_time: '11:00:00',
    party_size: 1,
    guest_id: 'g_1',
    guest: { id: 'g_1', first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com', phone: '+447700900123' },
    calendar_id: 'cal_1',
    appointment_service_id: 's_1',
    service_name_snapshot: 'Cut and finish',
    booking_model: 'unified_scheduling',
    communications: [],
    ...overrides,
  } as BookingDetail;
}

function view(overrides: Partial<BookingDetailViewInput> = {}) {
  return bookingDetailViewModel({
    booking: booking(),
    isAppointmentVenue: true,
    isAdmin: true,
    showPrimaryAction: true,
    detailPending: false,
    linked: null,
    policy: linkedDetailPolicy(undefined),
    diary: OPEN_DIARY_SCOPE,
    groupVisitQuery: { data: undefined, isError: false },
    visit: null,
    managedServices: { data: undefined },
    venue: { timezone: 'Europe/London', currency: 'GBP' } as VenueBootstrap,
    featureFlags: null,
    contactHidden: false,
    pendingCardNowMs: 0,
    cashDecidedLater: false,
    venueTimeZone: 'Europe/London',
    today: '2026-01-10',
    ...overrides,
  });
}

describe('bookingDetailViewModel', () => {
  it('reads an ordinary appointment: name, times, and every action', () => {
    const v = view();
    expect(v.guestName).toBe('Ada Lovelace');
    expect(v.isAppointmentBooking).toBe(true);
    expect(v.serviceName).toBe('Cut and finish');
    expect(v.timeRangeLabel).toBe('10:00 – 11:00');
    expect(v.durationMinutes).toBe(60);
    expect(v.canModify).toBe(true);
    expect(v.canReschedule).toBe(true);
    expect(v.primaryAction?.target).toBe('Seated');
    expect(v.destructiveActions.map((a) => a.target)).toEqual(['No-Show', 'Cancelled']);
    expect(v.next?.kind).toBe('arrived');
    expect(v.showActionsCard).toBe(true);
  });

  it.each([
    ['class', { class_instance_id: 'ci_1', inferred_booking_model: 'class_session' }],
    ['event', { experience_event_id: 'ev_1', inferred_booking_model: 'event_ticket' }],
    ['resource', { resource_id: 'r_1', inferred_booking_model: 'resource_booking' }],
  ] as const)('never offers Modify on a %s', (_kind, fields) => {
    const v = view({ booking: booking(fields as Partial<BookingDetail>) });
    expect(v.isAppointmentBooking).toBe(false);
    expect(v.canModify).toBe(false);
  });

  it('names the service with the option the client chose (LV-3)', () => {
    const v = view({ booking: booking({ service_name_snapshot: 'Haircut', service_variant_name: 'Short Hair' }) });
    expect(v.serviceName).toBe('Haircut – Short Hair');
  });

  it('before the day the main button is Reschedule, with no Arrived and no Start (AD-9, VI-2)', () => {
    const v = view({ today: '2026-01-09' });
    expect(v.next).toMatchObject({ kind: 'reschedule', label: 'Reschedule' });
    expect(v.cardArrived).toBe(false);
    expect(v.showInlinePrimary).toBe(false);
    expect(v.destructiveActions.map((a) => a.target)).toEqual(['No-Show', 'Cancelled']);
  });

  it('a client marked arrived too soon can still be put back', () => {
    const v = view({ today: '2026-01-09', booking: booking({ client_arrived_at: '2026-01-09T10:00:00Z' }) });
    expect(v.cardArrived).toBe(true);
    expect(v.next?.kind).toBe('reschedule');
  });

  it('Accept on a Pending booking is not held back to the day', () => {
    const v = view({ today: '2026-01-09', booking: booking({ status: 'Pending' }) });
    expect(v.primaryAction?.target).toBe('Booked');
  });

  it('after the day Start stays, since it is the way to Complete, and Arrived does not', () => {
    const v = view({ today: '2026-01-11' });
    expect(v.next).toMatchObject({ kind: 'status', target: 'Seated' });
    expect(v.cardArrived).toBe(false);
  });

  it('locks every action on someone else\'s calendar for a View only person', () => {
    const v = view({ diary: diaryScopeOf({ otherDiaries: 'view', ownCalendarIds: ['cal_mine'] }) });
    expect(v.diaryLocked).toBe(true);
    expect(v.canChange).toBe(false);
    expect(v.primaryAction).toBeUndefined();
    expect(v.destructiveActions).toEqual([]);
    expect(v.canResend).toBe(false);
    expect(v.next).toBeNull();
  });

  it('keeps the figures but no actions on a view-only link', () => {
    const v = view({
      linked: { act: 'none', venueId: 'v_2', venueName: 'Partner', pii: true },
      policy: linkedDetailPolicy('none'),
      booking: booking({ deposit_amount_pence: 2000, deposit_status: 'Pending' }),
    });
    expect(v.canChange).toBe(false);
    expect(v.showActionsCard).toBe(false);
    expect(v.showDepositActions).toBe(false);
    expect(v.hasDeposit).toBe(true);
    expect(v.depositLabel).toBe('£20.00');
  });

  it('withholds cancel on an edit grant, and keeps no-show', () => {
    const v = view({
      linked: { act: 'edit_existing', venueId: 'v_2', venueName: 'Partner', pii: true },
      policy: linkedDetailPolicy('edit_existing'),
    });
    expect(v.destructiveActions.map((a) => a.target)).toEqual(['No-Show']);
    expect(v.canCancelBooking).toBe(false);
  });

  it('hides the client contact, and still lets staff resend', () => {
    const v = view({ contactHidden: true });
    expect(v.guestEmail).toBeUndefined();
    expect(v.guestPhone).toBeUndefined();
    expect(v.showHiddenContact).toBe(true);
    expect(v.canResend).toBe(true);
  });

  it('offers the refund banner and the cash question on a cancelled cash deposit, until decided later', () => {
    const cancelled = booking({
      status: 'Cancelled',
      deposit_amount_pence: 2000,
      deposit_status: 'Paid',
      deposit_taken_in_cash: true,
    } as Partial<BookingDetail>);
    expect(view({ booking: cancelled }).showRefundBanner).toBe(true);
    expect(view({ booking: cancelled }).showCashToSettle).toBe(true);
    expect(view({ booking: cancelled, cashDecidedLater: true }).showCashToSettle).toBe(false);
  });

  it('says nothing for a deposit that was never required', () => {
    const v = view({ booking: booking({ deposit_status: 'Not Required' }) });
    expect(v.shownDepositStatus).toBeNull();
    expect(v.hasDeposit).toBe(false);
  });

  it('puts Take payment in the bar on a started visit with money owed, not in the card', () => {
    const v = view({
      booking: booking({ status: 'Seated', balance_due_pence: 4500 }),
      venue: { timezone: 'Europe/London', currency: 'GBP', in_person_payments_enabled: true } as VenueBootstrap,
    });
    expect(v.canTakePayment).toBe(true);
    expect(v.next?.kind).toBe('take_payment');
    expect(v.cardPayment).toBe(false);
  });

  it('leaves the inline primary to the host when it draws one', () => {
    expect(view({ booking: booking({ status: 'Pending' }) }).showInlinePrimary).toBe(true);
    expect(view({ booking: booking({ status: 'Pending' }), showPrimaryAction: false }).showInlinePrimary).toBe(false);
  });
});
