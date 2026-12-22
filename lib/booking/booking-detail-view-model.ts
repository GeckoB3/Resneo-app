/**
 * What the booking detail panel shows, worked out from the booking and the context it opened in
 * (codebase health plan 5.4.1). Pure: no hooks, no state. The panel reads its queries, the viewer's
 * diary scope and the link's grant, hands them here, and draws what comes back. Moved verbatim
 * from `components/bookings/BookingDetailContent.tsx`; the reasons for each rule stay beside it.
 */
import { resolveCardHoldUiState } from '@/lib/booking/card-hold';
import {
  bookingPaidInFull,
  bookingPaymentStateLabel,
  buildPaymentHistory,
  canTakeInPersonPayment,
  canRefundInPerson,
  isRecordedPayment,
  refundablePaymentsFor,
  pendingCardState,
} from '@/lib/payments/payment-display';
import { formatDayHeading } from '@/lib/dates/venue-dates';
import { resolveAppointmentVisit, toVisitEditTarget } from '@/lib/booking/appointment-visit';
import { bookingDay } from '@/lib/booking/booking-day';
import { bookingMoveKind } from '@/lib/booking/move-kind';
import { resolveBookingCoreDurationMinutes } from '@/lib/booking/booking-core-duration';
import { bookingDetailActions } from '@/lib/booking/booking-status-actions';
import { liveVisitServiceCount } from '@/lib/booking/cancel-scope';
import { isServiceLevelStatus, statusChangeCascadesAcrossVisit, visitLifecycleStatus } from '@/lib/booking/visit-status';
import { visitPartHidden as hasHiddenVisitPart } from '@/components/bookings/VisitPartHiddenNote';
import type { VisitSummaryBadge } from '@/components/bookings/VisitSummary';
import { bookingStatusVisualForKey } from '@/lib/booking/booking-status-visual';
import { guestVisitHistory } from '@/lib/booking/guest-visit-history';
import { bookingTimelineEventsForDisplay } from '@/lib/booking/booking-timeline';
import { bookingModelShortLabel, isTableReservationBooking } from '@/lib/booking/infer-booking-row-model';
import { partySizeLabel } from '@/lib/booking/terminology';
import type { LinkedBookingContext, LinkedDetailPolicy } from '@/lib/linked/linked-detail-policy';
import { showPosCheckout } from '@/lib/pos/pos-enabled';
import { canShowStaffAttendanceToggle, hasSettleableDeposit } from '@/lib/booking/booking-staff-indicators';
import { badgeTone, bookingMoney, moneyBadgeLabel, moneyWordIsPayment, priceRowFromLine } from '@/lib/booking/money-display-view';
import { owedDepositStatusLine, ownMessagesForOwedLine } from '@/lib/booking/deposit-owed-line';
import { owedLineFrom } from '@/lib/booking/server-deposit-fields';
import { serviceWithOption } from '@/lib/booking/service-with-option';
import { resolveStaffBookingLocation } from '@/lib/booking/staff-booking-location';
import type { DiaryScope } from '@/lib/roles/roles';
import type { BookingDetail, BookingStatus } from '@/types/booking-detail';
import type { VenueBootstrap, VenueFeatureFlagsPayload } from '@/types/venue';
import {
  CARD_HOLD_BADGE_TONE,
  formatBookingDateLabel,
  formatBookingTimeRange,
  formatDeposit,
  formatGuestName,
  TERMINAL_STATUSES,
} from '@/lib/booking/booking-detail-format';
import { bookingMoneyOwed, resolveNextAction } from '@/lib/booking/next-action';
import type { useGroupVisitBookings } from '@/lib/queries/useGroupVisit';
import type { useManagedServices } from '@/lib/queries/useServicesManage';

export interface BookingDetailViewInput {
  booking: BookingDetail;
  isAppointmentVenue: boolean;
  isAdmin: boolean;
  /** The host draws the primary status action itself when false. */
  showPrimaryAction: boolean;
  fallbackServiceName?: string | null;
  fallbackPractitionerName?: string | null;
  /** `booking` is still the /summary placeholder. */
  detailPending: boolean;
  linked: LinkedBookingContext | null;
  policy: LinkedDetailPolicy;
  diary: DiaryScope;
  /** The visit's rows (`useGroupVisitBookings`): its data and whether the read failed. */
  groupVisitQuery: Pick<ReturnType<typeof useGroupVisitBookings>, 'data' | 'isError'>;
  /** `resolveAppointmentVisit` over those rows, memoised by the panel. */
  visit: ReturnType<typeof resolveAppointmentVisit>;
  managedServices: Pick<ReturnType<typeof useManagedServices>, 'data'>;
  venue: VenueBootstrap | null;
  featureFlags: VenueFeatureFlagsPayload | null;
  contactHidden: boolean;
  /** `usePendingCardClock`'s now. */
  pendingCardNowMs: number;
  /** "Decide later" on the cash deposit question, for this opening of the booking. */
  cashDecidedLater: boolean;
  venueTimeZone: string;
  /** The venue's day (`useVenueToday`), which the panel keeps current while it is open. */
  today: string;
}

export function bookingDetailViewModel({
  booking,
  isAppointmentVenue,
  isAdmin,
  showPrimaryAction,
  fallbackServiceName,
  fallbackPractitionerName,
  detailPending,
  linked,
  policy,
  diary,
  groupVisitQuery,
  visit,
  managedServices,
  venue,
  featureFlags,
  contactHidden,
  pendingCardNowMs,
  cashDecidedLater,
  venueTimeZone,
  today,
}: BookingDetailViewInput) {
  const guestName = formatGuestName(booking);

  // Contact this booking belongs to — drives "Open in Contacts" (web parity) and
  // the guest-history "View contact" link. Falls back to the flat guest_id.
  const guestProfileId = booking.guest?.id ?? booking.guest_id ?? null;

  const isTable = isTableReservationBooking(booking);

  /**
   * The deposit status as staff should read it. "Not Required" is the column's
   * value for a booking that never had a deposit, and printing it raw put
   * "1 guest · Not Required" on every such booking; it means there is nothing to
   * say, so it says nothing (the web popover shows no deposit row either).
   */
  const shownDepositStatus =
    booking.deposit_status && booking.deposit_status !== 'Not Required' ? booking.deposit_status : null;
  const tableNames = (booking.table_assignments ?? []).map((t) => t.name).join(', ');
  const modelLabel = booking.inferred_booking_model
    ? bookingModelShortLabel(booking.inferred_booking_model)
    : null;
  const partyLabel = partySizeLabel(booking.party_size, {
    isAppointment: isAppointmentVenue,
    isTableReservation: isTable,
  });

  // Booked length — feeds the duration stepper on the reschedule sheet AND the
  // seed for the Modify sheet. Reads BOTH end columns: a guest-created
  // appointment has no `booking_end_time`, and treating that as "unknown length"
  // let Modify propose 30 minutes and shrink the booking on save.
  const rowDurationMinutes = resolveBookingCoreDurationMinutes(booking);

  /**
   * A booking in a group whose siblings have not arrived yet. Until they do
   * the panel cannot know whether this is a multi-service visit (per-row
   * Start / Complete, no bar-level one) or a party (an ordinary booking), so
   * it decides NOTHING that differs between the two: the service-level
   * actions stay off the card and the summary shows its skeleton rows. The
   * bar-level Start used to flash for a second before the rows landed and
   * then vanish (owner, 2026-09-10). A failed read is not pending: it falls
   * through to the single-booking layout rather than stranding the panel.
   */
  const visitPending =
    !!booking.group_booking_id && !groupVisitQuery.data && !groupVisitQuery.isError;

  /**
   * The status the header shows and acts from. A visit's is DERIVED from its
   * rows (web #187): Completed only when every live service is, Seated while
   * any is in progress, else the earliest stage. Start and Complete belong to
   * each service (buttons on the "Services in this visit" card), so the header
   * keeps only the visit-wide actions — Accept, No-show, Cancel — which the
   * server cascades across the rows whichever one is patched.
   */
  const headerStatus = visit
    ? visitLifecycleStatus(groupVisitQuery.data ?? [], booking.status)
    : booking.status;
  // The guest's history BEHIND this booking: from Arrived onwards the server's
  // totals already include it, so the raw numbers would have the panel cite
  // itself as a previous visit (see `guestVisitHistory`).
  const guestHistory = guestVisitHistory({
    status: booking.status,
    // One visit is counted once, on whichever of its services is seated first,
    // so every row of it must report the same history.
    siblingStatuses: visit ? (groupVisitQuery.data ?? []).map((r) => r.status) : undefined,
    visitCount: booking.guest?.visit_count,
    lastVisitDate: booking.guest?.last_visit_date,
    // A regular at a partner is not called new here (web booking-visit-history.ts).
    combinedVisitCount: booking.guest?.combined_visit_count,
  });
  /** A partner's booking says "First visit at {business}"; this business's own says "here". */
  const guestHistoryBusiness = linked?.venueName?.trim() || null;

  /**
   * View only and Hidden (roles plan §5.11): an appointment on someone else's calendar is look
   * only. A visit's header actions change every service in it, so one service on someone else's
   * calendar locks those too; each service's own Start and Complete follow its calendar (see
   * `VisitSummary`'s `canChangeRow`). Messaging, the client's notes and Records, and Checkout (the
   * till follows till rights) are not covered and stay.
   */
  const diaryLocked =
    diary.restricted &&
    (!diary.allows(booking) || (Boolean(visit) && (groupVisitQuery.data ?? []).some((row) => !diary.allows(row))));
  // A visit part this person cannot see (BKG-B-F16): only their own Start and Complete are offered.
  const visitPartHidden = hasHiddenVisitPart(booking);
  /** Status, attendance, Modify and Reschedule, resend, deposit and payment: the link's grant and the diary both. */
  const canChange = policy.canEdit && !diaryLocked;
  const canReschedule = !TERMINAL_STATUSES.has(booking.status) && canChange && !visitPartHidden;

  const actions = diaryLocked
    ? []
    : bookingDetailActions(headerStatus as BookingStatus, isTable).filter(
        (a) =>
          ((!visit && !visitPending) || (!isServiceLevelStatus(a.target) && !isServiceLevelStatus(headerStatus))) &&
          !(visitPartHidden && statusChangeCascadesAcrossVisit(headerStatus, a.target)),
      );

  // Booked length as the screen should read it: the visit's wall-clock span when
  // there is one, otherwise this row's own. Note this is the SPAN, gaps included
  // — not the sum of the services, which is a different number whenever a buffer
  // or processing gap sits between two of them, and which is what the visit is
  // edited by.
  const durationMinutes = visit?.totalMinutes ?? rowDurationMinutes;

  // Hero facts — the "what & when" surfaced directly under the guest header so
  // the most important info is visible before any action is taken.
  const practitionerName =
    booking.practitioner_name?.trim() || fallbackPractitionerName?.trim() || null;
  // A visit spread over several days (web #187) reads as its first and last
  // day; the card below lists each service on its own day.
  const dateLabel =
    visit?.spansDays && visit.startDate && visit.endDate
      ? `${formatDayHeading(visit.startDate)} – ${formatDayHeading(visit.endDate)}`
      : formatBookingDateLabel(booking.booking_date, booking.booking_time);
  const timeRangeLabel = visit
    ? visit.spansDays
      ? `${visit.startHm} – ${visit.endHm} over ${visit.services.length} services`
      : `${visit.startHm} – ${visit.endHm}`
    : formatBookingTimeRange(booking.booking_time, booking.booking_end_time, durationMinutes);
  // The list row's service label, then the service catalog by id (an older detail GET omits the
  // base name).
  const catalogServiceName =
    managedServices.data?.services.find(
      (s) => s.id === (booking.service_item_id ?? booking.appointment_service_id),
    )?.name?.trim() || null;
  // The row's own name snapshot (refetched with the detail) comes before the name
  // borrowed from the list row, which goes stale the moment a Modify changes the
  // service, and before the catalogue, which does not hold a partner venue's services
  // (a partner booking opened on its own read "Service" until 2026-09-20).
  // The option goes WITH the service ("Haircut – Short Hair"), never instead of it (LV-3).
  const serviceName = serviceWithOption(
    booking.service_name_snapshot?.trim() || fallbackServiceName?.trim() || catalogServiceName,
    booking.service_variant_name,
  );
  // Where the team has to be. Null for business-venue and legacy bookings, which
  // render nothing. The address rides on the booking row so it paints with the
  // /summary placeholder; the joining details arrive with the full detail, which
  // `detailPending` keeps the callout from mistaking for an unconfigured service.
  const staffLocation = resolveStaffBookingLocation({ ...booking, detailPending });
  const statusVisual = bookingStatusVisualForKey(booking.status);

  // Full modify (service/staff/slot) — appointment bookings in live statuses,
  // mirroring web `canStaffModifyBooking` + the appointment modify branch.
  // The booking's model decides how it moves (web
  // `StaffExpandedBookingModifyModal`): a class moves to another session, a
  // resource to another free slot, an event not at all (cancel and rebook).
  // A resource booking also carries its resource as `calendar_id`, so the
  // anchor columns alone mistook one for an appointment and offered Modify.
  const bookingModel = booking.inferred_booking_model ?? null;
  const isClassBooking = bookingModel === 'class_session' || !!booking.class_instance_id;
  const isEventBooking = bookingModel === 'event_ticket' || !!booking.experience_event_id;
  const isResourceBooking = bookingModel === 'resource_booking' || !!booking.resource_id;
  const isAppointmentBooking =
    !isClassBooking &&
    !isEventBooking &&
    !isResourceBooking &&
    !!(
      booking.appointment_service_id ||
      booking.service_item_id ||
      booking.practitioner_id ||
      booking.calendar_id
    );
  const canModify =
    !isTable &&
    isAppointmentBooking &&
    ['Pending', 'Booked', 'Confirmed', 'Seated'].includes(booking.status) &&
    canChange && !visitPartHidden;
  const complianceEnabled =
    featureFlags?.resolved?.compliance_records_enabled === true &&
    !!booking.guest &&
    !!(booking.appointment_service_id || booking.service_item_id);
  // Treatment records (web plan §9): the feature on and this person reaching records here. A
  // linked venue's booking asks the owning venue instead, so the card shows once the list answers.
  const treatmentRecordsHere =
    featureFlags?.resolved?.treatment_records_enabled === true && venue?.treatment_records_access === true;
  const treatmentGuestId = booking.guest?.id ?? booking.guest_id ?? null;
  const treatmentRecordsShown =
    Boolean(treatmentGuestId) &&
    !!(booking.appointment_service_id || booking.service_item_id) &&
    (linked ? policy.linked : treatmentRecordsHere);
  // Switched off at our own venue (web plan Appendix G): the card shows marked Off, offering an
  // admin the switch or a team member a note to ask one. Never on a linked venue's booking.
  const treatmentRecordsOffer =
    !linked &&
    !treatmentRecordsHere &&
    Boolean(treatmentGuestId) &&
    !!(booking.appointment_service_id || booking.service_item_id) &&
    (venue?.treatment_records_offer === 'switch_on' || venue?.treatment_records_offer === 'ask_admin')
      ? venue.treatment_records_offer
      : null;

  /**
   * What a visit hands the editing sheets, or null for an ordinary booking.
   *
   * Both sheets used to take this row alone, which is what let a visit come
   * apart: shortening the first service left the rest where they were (dead time
   * opens up), and moving it took the head away from the tail. With this set they
   * edit the whole visit through one endpoint instead.
   */
  const visitEdit =
    visit?.groupBookingId != null ? toVisitEditTarget(visit, visit.groupBookingId) : null;

  /** Arrived and Start are for the day itself (AD-9, VI-2; see `booking-day.ts`). */
  const day = bookingDay(booking.booking_date, today);
  const moveKind = bookingMoveKind({
    booking, canReschedule, isClassBooking, isEventBooking, isResourceBooking, linked: Boolean(linked),
  });
  const primaryAction = actions.find(
    (a) => a.kind === 'primary' && !(a.target === 'Seated' && day === 'before'),
  );
  const revertAction = actions.find((a) => a.kind === 'revert');
  // Reverts (undos) apply on the first tap — no arm/confirm — mirroring the web's
  // `isBookingInstantRevertTransition`: Undo confirm (Confirmed→Booked), Undo
  // Start (Seated→Booked, appointments only), Reopen (Completed→Seated) and Undo
  // No-Show (No-Show→Booked). Table "Unseat" (Seated→Booked on a reservation) is
  // the one revert that keeps a confirm, matching web. Only the genuinely
  // destructive actions (No-Show, Cancel) still arm→confirm.
  const revertIsInstant =
    !!revertAction &&
    // Reinstate (Cancelled -> Booked) confirms first, as on the web.
    booking.status !== 'Cancelled' &&
    (booking.status !== 'Seated' || revertAction.target !== 'Booked' || !isTable);
  // Cancelling a partner's booking needs the full grant (web `canCancel`);
  // no-show is an ordinary status change and stays with an edit grant.
  const destructiveActions = actions.filter(
    (a) => a.kind === 'destructive' && (policy.canCancel || a.target !== 'Cancelled'),
  );
  /** Cancelling and permanently deleting: the link's full grant, and the diary. */
  const canCancelBooking = policy.canCancel && !diaryLocked && !visitPartHidden;
  const timelineEvents = bookingTimelineEventsForDisplay(booking.events ?? []);

  // Hidden client contacts (roles plan §5.6): the server sends them as null, and
  // nothing here offers to call or email the client. A stale value never shows.
  const guestEmail = contactHidden ? undefined : booking.guest?.email?.trim();
  const guestPhone = contactHidden ? undefined : booking.guest?.phone?.trim();
  const showHiddenContact = contactHidden && Boolean(booking.guest || booking.guest_id);
  // The server sends the confirmation to the address it holds, so someone who
  // cannot see it can still resend it (web parity: the button is always there).
  const canResend = (!!guestEmail || showHiddenContact) && canChange;
  const hasDeposit = booking.deposit_amount_pence != null || !!shownDepositStatus;
  // Card-hold state (§9.1): when non-null the legacy deposit UI is replaced by
  // the card-aware pill/lines/actions everywhere in this component.
  const cardHoldState = resolveCardHoldUiState(
    {
      status: booking.status,
      deposit_status: booking.deposit_status ?? '',
      booking_date: booking.booking_date,
      // A list row's card state while the full payload (with `card_hold`) loads.
      card_state: (booking as { card_state?: string | null }).card_state ?? null,
    },
    booking.card_hold ?? null,
    { isAdmin },
  );
  // The booking's money (web codebase health plan §2.5): the server's `money_display` block, else
  // today's rules for an older server. Its badge, payments header and lines, in its currency.
  const money = bookingMoney(booking, { cardHold: Boolean(cardHoldState) });
  /** A full payment is never called a deposit (owner, 26 Nov 2026; web D1). */
  const paidInFull = moneyWordIsPayment(money, () => bookingPaidInFull(booking));
  const depositLabel = formatDeposit(booking.deposit_amount_pence, money.currency);
  // "Add card now" needs a client record of this business (never a linked partner's booking).
  const cardGuestId = linked ? null : booking.guest?.id ?? booking.guest_id ?? null;
  const canAddCard = !!cardGuestId && !!cardHoldState?.showAddCardNow;
  const cardHoldHasActions =
    !!cardHoldState &&
    (cardHoldState.showSendCardRequest ||
      cardHoldState.showConfirmWithoutCard ||
      canAddCard ||
      cardHoldState.showChargeAction ||
      cardHoldState.showRefundAction ||
      cardHoldState.showReleaseAction);
  // In-person payments (Tap to Pay §3.4/§7.8). The gate is deliberately strict:
  // when it is false the button does not exist in the tree at all, so a venue
  // that has not enabled the feature sees exactly today's screen.
  // Money actions follow the edit grant on a linked booking (web: the deposit
  // and card actions are withheld for a view-only link, the figures stay).
  const canTakePayment =
    canChange &&
    canTakeInPersonPayment({
      inPersonPaymentsEnabled: venue?.in_person_payments_enabled === true,
      isAppointmentVenue,
      status: booking.status,
      paymentState: booking.payment_state,
      balanceDuePence: booking.balance_due_pence,
      depositOutstanding: hasSettleableDeposit(booking.deposit_status),
    });
  const paymentStateLabel = booking.payment_state
    ? bookingPaymentStateLabel(booking.payment_state)
    : null;
  /**
   * A card payment whose Stripe webhook hasn't landed yet. Until it does the
   * booking still reads "Outstanding" with a live Take payment button, so
   * without this the only honest signal that money is already in flight is
   * invisible and the client gets charged twice. It has to be readable from the
   * COLLAPSED card too, hence the summary/expanded overrides below.
   */
  const pendingCard = pendingCardState({ payments: booking.payments, nowMs: pendingCardNowMs });
  const hasPendingCard = pendingCard.verdict !== 'none';
  const pendingCardPence = pendingCard.totalPence;
  /** A row this client watched decline, or one whose webhook is never coming,
   *  must not keep claiming money is in flight — it says what to check instead. */
  const pendingCardStale = pendingCard.verdict === 'stale';
  // Ledger history for reconciliation: pending, succeeded, failed and refunded.
  const paymentHistory = buildPaymentHistory(booking.payments, booking.id);

  /**
   * The money action is mirrored into the top toolbar beside Arrived/Confirm.
   * It previously lived only inside the collapsed "Payments & confirmation"
   * card, so collecting during a live checkout meant scrolling and expanding a
   * section with the client waiting.
   *
   * When the visit is settled the same slot reads "Paid" and still opens the
   * sheet. That is not only a status: `canTakeInPersonPayment` is false once
   * `payment_state` is 'paid', and the sheet had exactly one entry point, so a
   * fully paid booking previously had NO route to the refund UI at all.
   * Cancelled-but-paid bookings therefore keep the button too, since a refund is
   * precisely what they need.
   */
  // "Paid" opens the sheet's history and removal, which no longer need the card switch (2026-11-04).
  const isPaidInPerson = isAppointmentVenue && booking.payment_state === 'paid';
  /**
   * Checkout (POS app step 1, UX spec §13.3 `bk.checkout`). With the venue's `pos_enabled` on,
   * "Check out" takes the place of "Take payment": it opens the sale this booking is on, or starts
   * one from the booking with the rest of its visit, for every bookable model. `/charge` refuses a
   * booking that is on an open sale (plan §4.4.10), so the two are never offered together. With
   * the switch off, or on a partner's booking, nothing here changes and no POS request is made.
   */
  const posCheckout = showPosCheckout({
    venue,
    canEdit: policy.canEdit,
    linked: Boolean(linked),
    status: booking.status,
  });
  // "Paid" opens the payment sheet, which charges through `/charge`: not on a look-only booking.
  const showPaymentToolbarAction = posCheckout || canTakePayment || (isPaidInPerson && !diaryLocked);

  /**
   * Refunding used to be reachable only by opening the payment sheet and
   * spotting "Refund a payment" inside it — and on a settled booking the way in
   * is a button labelled "Paid", which reads as a status rather than an action.
   * Two taps, neither of them signposted. The ledger it acts on is already right
   * here in this section, so the action belongs beside it.
   *
   * Gated exactly like the one inside the sheet: admin-only, and needs a settled
   * row to act on. With "Card payments in person" off only recorded cash or other
   * payments count, since the server refunds no card then (2026-11-04), and the
   * button reads "Remove a payment" whenever those are all there is.
   */
  const showInPersonRefund =
    canChange &&
    canRefundInPerson({
      inPersonPaymentsEnabled: venue?.in_person_payments_enabled,
      isAppointmentVenue,
      isAdmin,
      payments: booking.payments,
      otherBusiness: Boolean(linked),
    });
  /** Only cash or other recorded payments to act on: those are removed, not refunded (2026-11-04). */
  const onlyRecordedToRemove =
    showInPersonRefund &&
    refundablePaymentsFor(booking.payments, venue?.in_person_payments_enabled === true, {
      otherBusiness: Boolean(linked),
    }).every(isRecordedPayment);

  // Web parity: deposit actions (send link / record cash / waive / refund) show
  // whenever the booking is active AND there is something the sheet can do;
  // cancelled bookings instead get a refund banner + a permanent-delete card.
  // Card-hold actions ignore the cancel gate: a kept late-cancellation hold stays
  // chargeable/releasable on a Cancelled booking (§9.3 amended).
  //
  // R21-1: the second half of that gate is new. This button opens `DepositSheet`,
  // whose legacy branch offers the three settle actions while a deposit is
  // outstanding and a Refund once it is `'Paid'` — nothing at all for
  // `'Not Required'`, `'Waived'`, `'Refunded'` or a booking with no deposit. It
  // used to open anyway, on a sheet whose only working control was Close (and,
  // before web tightened the route, on three buttons that quietly corrupted the
  // row). Taking money where no deposit was ever required is the in-person
  // payment path, not this one.
  const isCancelled = booking.status === 'Cancelled';
  const showDepositActions =
    canChange &&
    (cardHoldState
      ? cardHoldHasActions
      : !isCancelled &&
        (hasSettleableDeposit(booking.deposit_status) || booking.deposit_status === 'Paid'));
  const showRefundBanner =
    !cardHoldState && isCancelled && (booking.deposit_amount_pence ?? 0) > 0;
  /**
   * A cancelled booking still holding a deposit paid in cash (web QA PAY-A-F17): the server never
   * refunds cash, so staff say whether it was given back or kept, as the web's booking screen asks.
   * Known from the detail (`deposit_taken_in_cash`), or straight from the cancel's answer
   * (`cash_deposit_to_settle`, merged into the detail), whichever cancel made it. "Decide later"
   * hides it until the booking is opened again.
   */
  const showCashToSettle =
    showRefundBanner &&
    booking.deposit_status === 'Paid' &&
    canChange &&
    !cashDecidedLater &&
    (booking.deposit_taken_in_cash === true || (booking.cash_deposit_to_settle?.amount_pence ?? 0) > 0);
  /**
   * What an owed deposit waits for, until when, and what happens then (web deposit-handling plan
   * DH2): "Deposit £20.00 owed. Payment link sent today at 09:12. If it is not paid by tomorrow at
   * 09:12, the booking is cancelled." A kept booking says it stays booked. Not for a card hold, whose
   * own lines say it, nor a visit's part covered by the visit's one pay link. The server's line when
   * it sends one (web codebase standards plan P4.3); worked out here only for an older server.
   */
  const owedDepositLine = cardHoldState
    ? null
    : owedLineFrom(booking, () => owedDepositStatusLine({
        status: booking.status,
        depositStatus: booking.deposit_status,
        depositAmountPence: booking.deposit_amount_pence,
        isFullPayment: paidInFull,
        source: booking.source,
        createdAt: booking.created_at,
        linkedVisitId: booking.linked_visit_id,
        communications: ownMessagesForOwedLine(booking.communications, booking.group_booking_id),
        coveredByVisitLink: Boolean(booking.visit_pay_link),
        depositCancelAt: booking.deposit_cancel_at ?? null,
        timeZone: venueTimeZone,
      }));

  // Attendance — mirrors the web pills/actions.
  const guestConfirmed = !!booking.guest_attendance_confirmed_at;
  const staffConfirmed = !!booking.staff_attendance_confirmed_at;
  const arrived = !!booking.client_arrived_at;
  const attendanceRelevant = !TERMINAL_STATUSES.has(booking.status) || booking.status === 'Completed';
  // Web-parity gating: attendance controls hide on in-progress (Seated/Started),
  // terminal statuses, and walk-ins. Once a booking is started, attendance and
  // arrival are no longer actionable — the lifecycle has moved past them. A
  // `Confirmed` booking also drops the toggle: the "Undo confirm" status revert
  // below already cancels the confirmation, so the duplicate "Unconfirm" goes.
  const showAttendanceConfirmToggle =
    !diaryLocked && !visitPartHidden && canShowStaffAttendanceToggle(booking, revertAction?.target);
  const showArrivedToggle =
    !diaryLocked && !visitPartHidden &&
    !isTable &&
    booking.source !== 'walk-in' &&
    booking.status !== 'Seated' &&
    !TERMINAL_STATUSES.has(booking.status) &&
    // Marked arrived by a slip on another day: the way to take it back stays.
    (day === 'today' || arrived);

  // Dietary + occasion are restaurant concepts — only table reservations
  // surface them; appointment bookings show requests/internal/profile notes.
  // Price breakdown for the Payments card: items, totals, deposit, outstanding.
  // Same rule as the hero summary: until the total is known again, the rest of
  // the money is not worth printing either (see VisitSummary's settling guard).
  const priceRows = detailPending && money.total_pence == null ? [] : money.lines.map(priceRowFromLine);
  // The badges beside the status in the visit summary (web #190): a card hold's
  // own pill, else the money badge only when money is owed, charged or
  // refunded (a paid deposit is a line in the summary's money footer). A failed
  // collection shows even beside a card-hold pill: staff must not miss it.
  const moneyBadgeText = moneyBadgeLabel(money);
  const moneyBadgeView: VisitSummaryBadge | null =
    money.badge && moneyBadgeText && (!cardHoldState || money.badge.tone === 'danger')
      ? { label: moneyBadgeText, tone: badgeTone(money.badge.tone) }
      : null;
  const summaryBadges: VisitSummaryBadge[] = [
    ...(cardHoldState?.pill
      ? [{ label: cardHoldState.pill.label, tone: CARD_HOLD_BADGE_TONE[cardHoldState.pill.variant] as VisitSummaryBadge['tone'] }]
      : []),
    ...(moneyBadgeView ? [moneyBadgeView] : []),
  ];

  const hasNotes =
    !!booking.special_requests?.trim() ||
    !!booking.internal_notes?.trim() ||
    !!booking.guest?.customer_profile_notes?.trim() ||
    // The comment from booking time lives in `dietary_notes` for every model.
    !!booking.dietary_notes?.trim() ||
    (isTable && !!booking.occasion?.trim());

  /**
   * Cancel on a service of a visit that has more than one live service with this
   * business asks which to cancel (split-visit plan 7.7, G17, web parity).
   */
  const cancelNeedsChoice =
    !!visit && liveVisitServiceCount(groupVisitQuery.data ?? []) > 1;

  /**
   * The ONE next step, in the bar fixed at the bottom of the sheet (DD-16; never No-show, decision
   * 7). The card below keeps everything else, without a second copy of what the bar shows.
   */
  const next = resolveNextAction({
    status: headerStatus,
    primaryStatus: primaryAction ? { target: primaryAction.target, label: primaryAction.label } : null,
    canChange,
    arrivedOffered: showArrivedToggle,
    arrived,
    day,
    moveKind,
    posCheckout,
    canTakePayment,
    moneyOwed: bookingMoneyOwed(booking),
  });

  const cardArrived = showArrivedToggle && next?.kind !== 'arrived';
  const cardPayment = showPaymentToolbarAction && next?.kind !== 'checkout' && next?.kind !== 'take_payment';
  // Attendance toggles + (optionally) the primary action all live in one card;
  // skip rendering it entirely when there's nothing actionable.
  const showInlinePrimary = showPrimaryAction && !!primaryAction && next?.kind !== 'status';
  /**
   * The toggle row and the divider beneath it MUST share one condition. They
   * were two copies of the same expression, and only the row's copy gained
   * `showPaymentToolbarAction` when Take payment was added. A Started booking
   * hides both attendance toggles, so the row rendered with Take payment alone
   * while the divider vanished, leaving it flush against Undo start / Cancel.
   */
  const showToolbarRow = cardArrived || showAttendanceConfirmToggle || posCheckout || cardPayment;
  // A view-only link has no actions at all (web: the actions bar is hidden).
  const showActionsCard =
    policy.canEdit &&
    (showInlinePrimary ||
      showToolbarRow ||
      !!revertAction ||
      destructiveActions.length > 0);

  return {
    guestName, guestProfileId, isTable, shownDepositStatus, tableNames, modelLabel, partyLabel,
    rowDurationMinutes, visitPending, headerStatus, guestHistory, guestHistoryBusiness, diaryLocked,
    visitPartHidden, canChange, canReschedule, actions, durationMinutes, practitionerName, dateLabel,
    timeRangeLabel, serviceName, staffLocation, statusVisual, isClassBooking, isEventBooking,
    isResourceBooking, isAppointmentBooking, canModify, complianceEnabled, treatmentGuestId,
    treatmentRecordsShown, treatmentRecordsOffer, visitEdit, primaryAction, revertAction, revertIsInstant,
    destructiveActions, canCancelBooking, timelineEvents, guestEmail, guestPhone,
    today, moveKind, showHiddenContact, canResend, hasDeposit, cardHoldState, money, paidInFull, depositLabel,
    cardGuestId, canAddCard, cardHoldHasActions, canTakePayment, paymentStateLabel, hasPendingCard,
    pendingCardPence, pendingCardStale, paymentHistory, isPaidInPerson, posCheckout,
    showInPersonRefund, onlyRecordedToRemove, isCancelled, showDepositActions, showRefundBanner,
    showCashToSettle, owedDepositLine, guestConfirmed, staffConfirmed, arrived, attendanceRelevant,
    showAttendanceConfirmToggle, priceRows, summaryBadges, hasNotes, cancelNeedsChoice, next,
    cardArrived, cardPayment, showInlinePrimary, showToolbarRow, showActionsCard,
  };
}

export type BookingDetailView = ReturnType<typeof bookingDetailViewModel>;
