import * as Clipboard from 'expo-clipboard';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { BillingLockNotice } from '@/components/billing/BillingLockNotice';
import { BookingNotesSection } from '@/components/bookings/BookingNotesSection';
import { ComplianceCard } from '@/components/bookings/ComplianceCard';
import { DepositSheet, type DepositTarget } from '@/components/bookings/DepositSheet';
import { CashDepositPanel } from '@/components/bookings/detail/CashDepositPanel';
import { BookingAddCardSheet } from '@/components/bookings/BookingAddCardSheet';
import {
  TakePaymentSheet,
  type TakePaymentTarget,
} from '@/components/bookings/TakePaymentSheet';
import { GroupVisitCards } from '@/components/bookings/GroupVisitCards';
import { MessageGuestSection } from '@/components/bookings/MessageGuestSection';
import { TreatmentRecordCard } from '@/components/bookings/TreatmentRecordCard';
import { TreatmentRecordsOfferCard } from '@/components/treatment-records/TreatmentRecordsOfferCard';
import {
  ModifyBookingSheet,
  type ModifyBookingTarget,
} from '@/components/bookings/ModifyBookingSheet';
import { RescheduleSheet, type RescheduleTarget } from '@/components/calendar/RescheduleSheet';
import { ClassSessionMoveSheet, type ClassMoveTarget } from '@/components/bookings/ClassSessionMoveSheet';
import { ResourceMoveSheet, type ResourceMoveTarget } from '@/components/bookings/ResourceMoveSheet';
import { DocumentsSection } from '@/components/clients/DocumentsSection';
import { LinkedComplianceSection } from '@/components/linked/LinkedComplianceSection';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CollapsibleCard } from '@/components/ui/CollapsibleCard';
import { Text } from '@/components/ui/Text';
import { areaCopy } from '@/lib/collective-area/copy';
import { ANALYTICS_EVENTS, track } from '@/lib/analytics';
import { ApiError } from '@/lib/api/client';
import { depositSummaryPart, pendingCardPayments } from '@/lib/payments/payment-display';
import { usePendingCardClock } from '@/lib/payments/usePendingCardClock';
import { useVenueToday } from '@/lib/dates/use-venue-today';
import { calendarDateInTimeZone } from '@/lib/dates/venue-dates';
import { canMarkNoShowForSlot, clampNoShowGraceMinutes } from '@/lib/booking/no-show-grace';
import { bookingSourceLabel } from '@/lib/booking/booking-source-label';
import { useCommunicationPolicies } from '@/lib/queries/useCommunications';
import { useAcceptUnpaidGuard } from '@/components/bookings/AcceptUnpaidSheet';
import { resolveAppointmentVisit } from '@/lib/booking/appointment-visit';
import { type CancelledBy, type CancelScope } from '@/lib/booking/cancel-scope';
import { VisitPartHiddenNote } from '@/components/bookings/VisitPartHiddenNote';
import { formatTimelineEventTime } from '@/lib/booking/booking-timeline';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import {
  useDeleteBooking,
  useResendConfirmation,
  useSetBookingAttendance,
} from '@/lib/queries/useBookingMutations';
import { useGroupVisitBookings } from '@/lib/queries/useGroupVisit';
import { useManagedServices } from '@/lib/queries/useServicesManage';
import {
  linkedContextFromBooking,
  linkedDetailPolicy,
  type LinkedBookingContext,
} from '@/lib/linked/linked-detail-policy';
import { staffBookingLocationPillLabel } from '@/lib/booking/staff-booking-location';
import { useToast } from '@/providers/ToastProvider';
import { useVenueContext } from '@/providers/VenueProvider';
import { useClientContactHidden, useDiaryScope } from '@/providers/ViewerAccessProvider';
import { ROLES_COPY } from '@/lib/roles/roles';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { BookingDetail, BookingStatus } from '@/types/booking-detail';
import { CONFIRM_ARM_MS } from '@/lib/ui/confirm-arm';
import { useVisitPartnerLines } from '@/lib/queries/useVisitPartnerLines';
import { useContactLinks } from '@/lib/phone/contact-links';
import { formatDeposit, formatShortDate } from '@/lib/booking/booking-detail-format';
import { DetailRow } from '@/components/bookings/detail/DetailRows';
import { GuestHistoryBody, LinkedGuestHistoryBody } from '@/components/bookings/detail/GuestHistoryBodies';
import { useCancelWithWhoQuestion } from '@/components/bookings/detail/WhoCancelled';
import { ActionBarPortal } from '@/components/bookings/detail/ActionBarSlot';
import { BookingActionBar } from '@/components/bookings/detail/BookingActionBar';
import { BookingHeroCard } from '@/components/bookings/detail/BookingHeroCard';
import { BookingStatusCard } from '@/components/bookings/detail/BookingStatusCard';
import { BookingPaymentsCard } from '@/components/bookings/detail/BookingPaymentsCard';
import { MOVE_ACTION_KEY, bookingMoreActions } from '@/components/bookings/detail/bookingMoreActions';
import { type NextAction } from '@/lib/booking/next-action';
import { bookingDetailViewModel } from '@/lib/booking/booking-detail-view-model';
import { visitHistoryCountLabel } from '@/lib/booking/guest-visit-history';

type BookingDetailContentProps = {
  booking: BookingDetail;
  isAppointmentVenue?: boolean;
  /** Gates admin-only actions (e.g. deposit refunds). */
  isAdmin?: boolean;
  /**
   * A status change. A cancel of one service of a visit may carry
   * `cancelScope: 'service'` (split-visit plan G17): only that service is
   * cancelled, and the rest of the visit stays. Without it the server cancels
   * every live service of the visit at this business, as before.
   */
  onStatusChange: (
    status: BookingStatus,
    options?: { cancelScope?: CancelScope; cancelledBy?: CancelledBy },
  ) => void;
  actionLoading?: boolean;
  /** Called after a permanent delete so the host can dismiss/navigate away. */
  onDeleted?: () => void;
  /**
   * Kept for a host that surfaces the primary status action itself. Since
   * 2026-09-10 no host does: the sheet used to pin it in a bottom bar, which
   * sat behind Android's navigation bar, started only ONE row of a visit, and
   * was not visit-aware (owner's ask: the forward action lives in this card
   * with Take payment, Arrived and Confirm, and a multi-service visit has no
   * bar-level Start at all because every row carries its own),
   * so it hides the inline copy. The full-screen route keeps it inline.
   */
  showPrimaryAction?: boolean;
  /**
   * Service label from the originating list row. The detail GET only returns
   * `service_variant_name` (null for plain services — the base name lives in the
   * list's computed `booking_item_name`), so the host passes that through to keep
   * the service name visible in the hero. Mirrors the web detail header.
   */
  fallbackServiceName?: string | null;
  /**
   * Practitioner/staff name from the list row that opened the detail — the
   * detail GET doesn't return `practitioner_name`, so without this the hero's
   * "with {staff}" line is always blank for appointments.
   */
  fallbackPractitionerName?: string | null;
  /**
   * True while `booking` is still the lightweight /summary placeholder. Only the
   * full GET resolves an online booking's joining details from the service, so
   * without this the location callout would report "no meeting link is set" for
   * the moment before the full detail lands.
   */
  detailPending?: boolean;
  /**
   * Set when the booking belongs to a linked venue and was reached through the
   * link. The grant then decides what the panel offers (web `linkedAct`,
   * `lib/linked/linked-detail-policy`): a view-only link shows everything and
   * changes nothing; an edit grant keeps the status, attendance, Modify,
   * Reschedule, notes, messaging and deposit actions; only a full grant may
   * cancel, rebook or start a new booking for the guest. The guest's history
   * and Records are read under the partner's venue, so the panel keeps them;
   * only "Open in Contacts" goes, since a partner's guest is not in our
   * Contacts.
   */
  linked?: LinkedBookingContext | null;
  /**
   * Called once Checkout has opened this booking's sale (POS venues only), so a host that shows
   * this panel in a sheet can close the sheet rather than leave it over the sale screen.
   */
  onOpenedSale?: () => void;
  /**
   * Called as this panel opens another screen (the client, another of their bookings, a new booking,
   * a treatment record), so a host that shows it in a sheet closes the sheet rather than leave a
   * Modal over the pushed screen (UX audit AD-6: the client opened behind the booking).
   */
  onLeave?: () => void;
  /** The client was marked arrived from here, so the host can offer Undo. */
  onArrived?: () => void;
};

export function BookingDetailContent({
  booking,
  isAppointmentVenue = false,
  isAdmin = false,
  onStatusChange,
  actionLoading = false,
  onDeleted,
  showPrimaryAction = true,
  fallbackServiceName,
  fallbackPractitionerName,
  detailPending = false,
  linked: linkedProp = null,
  onOpenedSale,
  onLeave,
  onArrived,
}: BookingDetailContentProps) {
  const contactLinks = useContactLinks();
  const { colors } = useTheme();
  const router = useRouter();
  /** Every way out of the panel to another screen goes through here (see `onLeave`). */
  const leaveTo = (href: Href) => {
    router.push(href);
    onLeave?.();
  };
  const toast = useToast();
  const { venue, featureFlags } = useVenueContext();
  const contactHidden = useClientContactHidden(booking.contacts_hidden);
  // The link context the caller passed, else the booking's own (a partner's booking reached from
  // "View booking" after creating it, or any other way in that does not carry the link).
  const viewerLink = booking.viewer_link;
  const linked = useMemo(() => linkedProp ?? linkedContextFromBooking(viewerLink), [linkedProp, viewerLink]);
  // What a linked venue's booking lets us do; everything, for our own.
  const policy = linkedDetailPolicy(linked?.act);
  // Other people's diaries (roles plan §5.11, §7.3): the open scope for everyone on "Can book and
  // change", which allows everything, so nothing below changes for them.
  const diary = useDiaryScope();
  // Resolve the service name from the staff service list when neither the detail
  // nor the list row supplied it (covers entry points other than the bookings
  // list — calendar, contacts, the full-screen route). Cached + staff-readable.
  const managedServices = useManagedServices();
  const [rescheduleTarget, setRescheduleTarget] = useState<RescheduleTarget | null>(null);
  const [classMoveTarget, setClassMoveTarget] = useState<ClassMoveTarget | null>(null);
  /** When the panel opened: "can still self-cancel" is judged against it (no clock read in render). */
  const [openedAt] = useState(() => Date.now());
  const [resourceMoveTarget, setResourceMoveTarget] = useState<ResourceMoveTarget | null>(null);
  const [modifyTarget, setModifyTarget] = useState<ModifyBookingTarget | null>(null);
  const [depositTarget, setDepositTarget] = useState<DepositTarget | null>(null);
  // "Add card now" (card-on-file §6.7): the desk screen, opened after the card sheet closes.
  const [addCardOpen, setAddCardOpen] = useState(false);
  const [takePaymentTarget, setTakePaymentTarget] = useState<TakePaymentTarget | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  // Two-step confirm for destructive/irreversible actions. `Alert.alert` is a
  // no-op on react-native-web, so we arm the button (label flips to "Tap to
  // confirm") and disarm after a few seconds if the user doesn't follow through.
  const [pendingConfirm, setPendingConfirm] = useState<BookingStatus | null>(null);
  /**
   * A visit across businesses (web split-visit plan 7.7, D9): the other businesses' live services,
   * which a cancel here leaves booked. Never the opened booking's own business.
   */
  const partnerLinesByVisit = useVisitPartnerLines([booking.linked_visit_id]);
  const otherPartLines = (partnerLinesByVisit.get(booking.linked_visit_id ?? '') ?? []).filter(
    (l) => l.status !== 'Cancelled' && l.booking_id !== booking.id && l.venue_id !== booking.venue_id,
  );
  /**
   * The business's cancellation message setting, read only for a visit across businesses, where the
   * cancel prompt says whether the client will be told what is cancelled and what stays (web QA
   * BKG-B-F13). A partner's booking follows the partner's setting, which this login cannot read.
   */
  const cancellationPolicies = useCommunicationPolicies({ enabled: otherPartLines.length > 0 && !linked });
  /**
   * Cancel on one service of a visit with more than one live service asks which
   * (split-visit plan 7.7, G17): just this service, or every service the client
   * has with this business on the visit. Each answer is its own button, so the
   * choice is the confirmation.
   */
  const [cancelChoiceOpen, setCancelChoiceOpen] = useState(false);
  /** "Decide later" on the cash deposit question, for this opening of the booking. */
  const [cashDecidedLater, setCashDecidedLater] = useState(false);
  const [resendArmed, setResendArmed] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resend = useResendConfirmation(booking.id);
  const attendance = useSetBookingAttendance(booking.id);
  const acceptUnpaidGuard = useAcceptUnpaidGuard();
  const deleteBooking = useDeleteBooking(booking.id);

  // Funnel: the booking detail opened (re-fires if the host swaps in a new id).
  useEffect(() => {
    track(ANALYTICS_EVENTS.bookingDetailOpened, { bookingId: booking.id });
  }, [booking.id]);

  // No-show grace guard mirrors web `canMarkNoShowForSlot`: the action stays
  // disabled until the booking start + the venue's grace window has elapsed.
  // A 60s tick re-evaluates the clock so the action unlocks without a reopen.
  const venueTimeZone = venue?.timezone?.trim() || 'Europe/London';
  // Arrived and Start are offered on the venue's day of the booking; this moves on at midnight.
  const venueToday = useVenueToday(venueTimeZone);
  // Web clamps the configured grace to 10–60 (default 15) before gating.
  const noShowGraceMinutes = clampNoShowGraceMinutes(venue?.no_show_grace_minutes);
  const [noShowTick, setNoShowTick] = useState(0);
  const noShowAllowed = canMarkNoShowForSlot(
    booking.booking_date,
    booking.booking_time,
    noShowGraceMinutes,
    venueTimeZone,
  );
  // The guard only flips from disabled→enabled when the booking is today and
  // grace hasn't lapsed; past/future days are decided. Run the minute clock only
  // for that window — and only while a no-show is even offerable (Booked /
  // Confirmed) — so terminal rows and other days never hold a timer.
  const noShowPending =
    !noShowAllowed &&
    (booking.status === 'Booked' || booking.status === 'Confirmed') &&
    booking.booking_date === calendarDateInTimeZone(new Date(), venueTimeZone);
  useEffect(() => {
    if (!noShowPending) return;
    const id = setInterval(() => setNoShowTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
    // noShowTick advances the clock each minute; re-running re-checks the guard.
  }, [noShowPending, noShowTick]);

  /**
   * Clock for ageing out a `pending` card row (see `usePendingCardClock`). Runs
   * only while there IS such a row, so an ordinary booking holds no timer.
   */
  const pendingCardNowMs = usePendingCardClock(
    pendingCardPayments(booking.payments).length > 0,
  );

  const armConfirm = (target: BookingStatus) => {
    setPendingConfirm(target);
    hapticWarning();
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    confirmTimer.current = setTimeout(() => setPendingConfirm(null), CONFIRM_ARM_MS);
  };

  const copyReference = async () => {
    await Clipboard.setStringAsync(booking.id);
    hapticSuccess();
    setCopiedRef(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopiedRef(false), 2000);
  };

  /**
   * The whole visit, when this booking is one service of several.
   *
   * The calendar merges a visit into one bar and opens its EARLIEST segment, so
   * without this the panel reported that segment's time and length for the whole
   * thing: a visit running 10:00 to 12:15 opened showing "10:00 – 11:00 · 1h",
   * disagreeing with the bar that had just been tapped. Null for a party, for an
   * ordinary booking, and while the query is still loading — every one of which
   * wants the single-row facts below.
   *
   * The same query already backs `GroupVisitCards` further down, so this is a
   * cache hit rather than a second request.
   */
  // A partner's booking's siblings live in the partner's rows (web #187 takes
  // `owner_venue_id` on the list under a full-details grant).
  const groupVisitQuery = useGroupVisitBookings(booking.group_booking_id, linked?.venueId ?? null);
  const visit = useMemo(
    () => resolveAppointmentVisit(groupVisitQuery.data ?? []),
    [groupVisitQuery.data],
  );
  const view = bookingDetailViewModel({
    booking, isAppointmentVenue, isAdmin, showPrimaryAction, fallbackServiceName, fallbackPractitionerName,
    detailPending, linked, policy, diary, groupVisitQuery, visit, managedServices, venue, featureFlags,
    contactHidden, pendingCardNowMs, cashDecidedLater, venueTimeZone, today: venueToday,
  });
  const {
    guestName, guestProfileId, isTable, shownDepositStatus, tableNames, modelLabel, partyLabel,
    rowDurationMinutes, guestHistory, guestHistoryBusiness, diaryLocked, visitPartHidden, canChange, moveKind,
    durationMinutes, practitionerName, serviceName, staffLocation, isAppointmentBooking, canModify, complianceEnabled, treatmentGuestId,
    treatmentRecordsShown, treatmentRecordsOffer, visitEdit, canCancelBooking, timelineEvents, guestEmail, guestPhone,
    cardHoldState, money, paidInFull, depositLabel, cardGuestId, isCancelled, showRefundBanner,
    showCashToSettle, hasNotes, cancelNeedsChoice, next, showActionsCard,
  } = view;
  // A partner's guest is not in our Contacts (web: no contacts link in a linked context).
  const openGuestContact =
    guestProfileId && policy.showContactsLink
      ? () => leaveTo(`/client/${guestProfileId}` as Href)
      : null;

  const openModify = () =>
    setModifyTarget({
      id: booking.id,
      guestName,
      date: booking.booking_date,
      // A visit's schedule belongs to its FIRST service, whichever segment the
      // calendar opened.
      time: visit ? `${visit.startHm}:00` : booking.booking_time,
      durationMinutes,
      practitionerId: booking.calendar_id ?? booking.practitioner_id ?? null,
      serviceId: booking.appointment_service_id ?? booking.service_item_id ?? null,
      usesServiceItem: !booking.appointment_service_id && !!booking.service_item_id,
      serviceVariantId: booking.service_variant_id ?? null,
      visit: visitEdit,
      // A partner's booking is modified against the partner's catalogue.
      ownerVenueId: linked?.venueId ?? null,
      // The version the sheet opens on: a colleague's change since is refused, not undone (X-F2).
      updatedAt: booking.updated_at ?? null,
    });

  const paymentSheetTarget = (initialMode?: 'menu' | 'refund'): TakePaymentTarget => ({
    id: booking.id,
    guestName,
    // Absent when it is hidden from this person, is a partner's client and may be, or has not loaded (MO-5).
    guestEmail: guestEmail || (contactHidden || linked || !booking.guest ? undefined : null),
    guestId: linked || contactHidden ? null : (booking.guest?.id ?? booking.guest_id ?? null),
    ownerVenueName: linked?.venueName ?? null,
    ownerVenueId: linked?.venueId ?? null,
    balanceDuePence: booking.balance_due_pence ?? null,
    visitPayment: booking.visit_payment ?? null,
    isAdmin,
    payments: booking.payments ?? [],
    cardPresentReady: venue?.card_present_ready === true,
    cardRefundsAllowed: venue?.in_person_payments_enabled === true,
    initialMode,
  });

  // Two zero-argument handlers rather than one that takes the mode: passed
  // straight to `onPress`, a parameterised opener would receive the press event
  // as its first argument and open the sheet on a GestureResponderEvent.
  const openTakePayment = () => setTakePaymentTarget(paymentSheetTarget());
  const openRefund = () => setTakePaymentTarget(paymentSheetTarget('refund'));

  const toggleAttendance = (field: 'staff_attendance_confirmed' | 'client_arrived', next: boolean) => {
    const run = (acceptUnpaid: boolean) => {
      attendance.mutate(
        { [field]: next, ...(acceptUnpaid ? { accept_unpaid: true as const } : {}) },
        {
          onSuccess: () => {
            hapticSuccess();
            if (field === 'client_arrived' && next) onArrived?.();
          },
          onError: (error) => {
            // Confirming attendance on a Pending booking promotes it to
            // Confirmed, so the server runs the same unpaid guard as Accept.
            if (
              !acceptUnpaid &&
              acceptUnpaidGuard.intercept(booking.id, error, () => run(true))
            ) {
              return;
            }
            toast.error(error instanceof ApiError ? error.message : 'Could not update attendance.');
          },
        },
      );
    };
    run(false);
  };

  // Resend confirmation — two-step (arm → confirm) since Alert is a web no-op.
  const handleResend = () => {
    if (!resendArmed) {
      setResendArmed(true);
      hapticWarning();
      if (resendTimer.current) clearTimeout(resendTimer.current);
      resendTimer.current = setTimeout(() => setResendArmed(false), CONFIRM_ARM_MS);
      return;
    }
    setResendArmed(false);
    if (resendTimer.current) clearTimeout(resendTimer.current);
    resend.mutate(undefined, {
      onSuccess: () => toast.success('Confirmation resent to the client.'),
      onError: (error) =>
        toast.error(error instanceof ApiError ? error.message : 'Could not resend the confirmation.'),
    });
  };

  // Permanent delete (cancelled bookings only) — two-step arm → confirm.
  const handleDelete = () => {
    if (!deleteArmed) {
      setDeleteArmed(true);
      hapticWarning();
      if (deleteTimer.current) clearTimeout(deleteTimer.current);
      deleteTimer.current = setTimeout(() => setDeleteArmed(false), CONFIRM_ARM_MS);
      return;
    }
    setDeleteArmed(false);
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    deleteBooking.mutate(undefined, {
      onSuccess: () => {
        hapticSuccess();
        toast.success('Booking deleted.');
        onDeleted?.();
      },
      onError: (error) =>
        toast.error(error instanceof ApiError ? error.message : 'Could not delete the booking.'),
    });
  };

  /** The cancel, asking "Who cancelled?" first when the server says it must (R1125-F4). */
  const whoCancelled = useCancelWithWhoQuestion({
    bookingId: booking.id,
    cancelAsksWhoFallback: booking.cancel_asks_who === true,
    messageFallback: booking.cancel_question_message ?? null,
    visitRows: visit ? (groupVisitQuery.data ?? []) : null,
    onStatusChange,
  });
  const sendCancel = whoCancelled.sendCancel;

  const chooseCancel = (scope: CancelScope) => {
    setCancelChoiceOpen(false);
    void sendCancel(scope);
  };

  const handleActionPress = (target: BookingStatus, _label: string, destructive?: boolean) => {
    // Web parity: no-show is rejected before the grace window lapses. Mirror the
    // guard here so an armed button can't fire early (the backend also enforces).
    if (target === 'No-Show' && !noShowAllowed) {
      toast.error(
        `No-show can only be marked ${noShowGraceMinutes} minutes after the booking start time.`,
      );
      return;
    }
    if (target === 'Cancelled' && cancelNeedsChoice) {
      // The two answers below are the confirmation; no arm step on top of them.
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      setPendingConfirm(null);
      hapticWarning();
      setCancelChoiceOpen((open) => !open);
      return;
    }
    if (destructive) {
      if (pendingConfirm === target) {
        if (confirmTimer.current) clearTimeout(confirmTimer.current);
        setPendingConfirm(null);
        if (target === 'Cancelled') {
          void sendCancel(null);
          return;
        }
        track(ANALYTICS_EVENTS.bookingStatusChanged, { to: target });
        onStatusChange(target);
      } else {
        armConfirm(target);
      }
      return;
    }
    track(ANALYTICS_EVENTS.bookingStatusChanged, { to: target });
    onStatusChange(target);
  };

  const runNext = (n: NextAction) => {
    if (n.kind === 'arrived') toggleAttendance('client_arrived', true);
    else if (n.kind === 'status') handleActionPress(n.target, n.label);
    else if (n.kind === 'take_payment') openTakePayment();
    else if (n.kind === 'reschedule') moreActions.find((a) => a.key === MOVE_ACTION_KEY)?.onPress();
  };

  const moreActions = bookingMoreActions({
    booking, guestName, guestPhone, guestEmail, contactLinks, leaveTo, linked, moveKind, canModify,
    canRebook: policy.canRebook, isAppointmentBooking,
    isTable, visit, visitEdit, durationMinutes, rowDurationMinutes, openModify,
    setClassMoveTarget, setResourceMoveTarget, setRescheduleTarget,
  });

  return (
    <View style={styles.container}>
      {/* A partner's booking says so first, with what the link lets us do (the
          web's banner copy for a view-only or edit-only grant). */}
      {linked ? (
        <View
          style={[
            styles.linkedNote,
            { backgroundColor: colors.surfaceRaised, borderColor: colors.border },
          ]}>
          {/* A member of our collective is named like any member, without the old linked-accounts
              pill (web parity, 2026-11-22); a plain account link keeps it. */}
          {linked.inCollective || viewerLink?.in_collective === true ? null : (
            <Badge label="Linked" tone="warning" />
          )}
          <View style={styles.linkedNoteText}>
            {/* Whose booking this is, named as the diary names that venue: a partner that shares
                your name carries its town (CQ-07, W6-12; web `staff.partner.at`). */}
            <Text variant="label" testID="linked-owner-venue">
              {areaCopy('staff.partner.at', { venue: linked.venueName })}
            </Text>
            {diaryLocked && !policy.viewOnly ? (
              <Text variant="bodySmall" tone="secondary">
                {ROLES_COPY['diary.booking']}
              </Text>
            ) : policy.banner ? (
              <Text variant="bodySmall" tone="secondary">
                {policy.banner}
              </Text>
            ) : null}
          </View>
        </View>
      ) : diaryLocked ? (
        // View only and Hidden (§5.11): why the actions are missing.
        <View
          style={[
            styles.linkedNote,
            { backgroundColor: colors.surfaceRaised, borderColor: colors.border },
          ]}>
          <SymbolView
            name={{ ios: 'lock.fill', android: 'lock', web: 'lock' }}
            tintColor={colors.textMuted}
            size={14}
          />
          <Text variant="bodySmall" tone="secondary" style={styles.linkedNoteText}>
            {ROLES_COPY['diary.booking']}
          </Text>
        </View>
      ) : visitPartHidden ? (
        <VisitPartHiddenNote />
      ) : null}

      {/* The bill has paused changes (AS-12): Plan opens through `leaveTo`, so a sheet over it closes. */}
      <BillingLockNotice onOpenPlan={leaveTo} />

      {/* Hero — identity, then the appointment at a glance, then contact + quick actions */}
      <BookingHeroCard
        booking={booking}
        view={view}
        visit={visit}
        groupVisitQuery={groupVisitQuery}
        policy={policy}
        diary={diary}
        detailPending={detailPending}
        openGuestContact={openGuestContact}
        contactLinks={contactLinks}
      />

      <ActionBarPortal>
        <BookingActionBar
          bookingId={booking.id}
          next={next}
          loading={next?.kind === 'arrived' ? attendance.isPending : actionLoading}
          onNext={runNext}
          onOpenedSale={onOpenedSale}
          // Before the day the move is the main button, so the menu does not hold a second copy.
          more={next?.kind === 'reschedule' ? moreActions.filter((a) => a.key !== MOVE_ACTION_KEY) : moreActions}
        />
      </ActionBarPortal>

      {/* Status & attendance — primary transition (inline contexts only), then
          arrived/confirm toggles, then a divided revert/destructive row. */}
      {showActionsCard ? (
        <BookingStatusCard
          booking={booking}
          view={view}
          actionLoading={actionLoading}
          onOpenedSale={onOpenedSale}
          attendance={attendance}
          toggleAttendance={toggleAttendance}
          handleActionPress={handleActionPress}
          openTakePayment={openTakePayment}
          pendingConfirm={pendingConfirm}
          noShowAllowed={noShowAllowed}
          noShowGraceMinutes={noShowGraceMinutes}
          otherPartLines={otherPartLines}
          cancelChoiceOpen={cancelChoiceOpen}
          setCancelChoiceOpen={setCancelChoiceOpen}
          chooseCancel={chooseCancel}
          cancellationPolicies={cancellationPolicies}
          linked={linked}
          whoCancelled={whoCancelled}
        />
      ) : null}

      {/* Group booking (several people): the others in the group. A one-client
          multi-service visit is the summary at the top instead (web #190). */}
      {booking.group_booking_id ? (
        <GroupVisitCards
          groupBookingId={booking.group_booking_id}
          currentBookingId={booking.id}
          personLabel={booking.person_label}
          ownerVenueId={linked?.venueId ?? null}
        />
      ) : null}

      {/* Details — secondary facts, collapsed by default (compact-first) */}
      <CollapsibleCard
        title="Details"
        summary={[
          partyLabel,
          cardHoldState
            ? cardHoldState.pill?.label ?? 'Card'
            : depositSummaryPart({ status: shownDepositStatus, hasAmount: Boolean(depositLabel), paidInFull }),
        ]
          .filter(Boolean)
          .join(' · ')}>
        <View style={styles.details}>
          <DetailRow label="Party" value={partyLabel} />
          {serviceName ? <DetailRow label="Service" value={serviceName} /> : null}
          {practitionerName ? <DetailRow label="With" value={practitionerName} /> : null}
          {modelLabel ? <DetailRow label="Type" value={modelLabel} /> : null}
          {/* Short marker only — the hero callout carries the address itself, and
              repeating it here would give the same text two touch targets. */}
          {staffLocation ? (
            <DetailRow label="Location" value={staffBookingLocationPillLabel(staffLocation.kind)} />
          ) : null}
          {booking.area_name ? <DetailRow label="Area" value={booking.area_name} /> : null}
          {tableNames ? <DetailRow label="Table" value={tableNames} /> : null}
          {cardHoldState ? (
            <DetailRow
              label="Card"
              value={cardHoldState.pill?.label ?? cardHoldState.lines[0] ?? 'Card'}
            />
          ) : depositLabel || shownDepositStatus ? (
            <DetailRow
              label={paidInFull ? 'Payment' : 'Deposit'}
              value={
                depositLabel
                  ? `${depositLabel}${shownDepositStatus ? ` · ${shownDepositStatus}` : ''}`
                  : shownDepositStatus ?? ''
              }
            />
          ) : null}
          {/* Both read the history BEHIND this booking, like the header — a
              seated booking is inside the server's totals and would otherwise
              date the guest's previous visit to the day you ticked them in. */}
          <DetailRow
            label="Previous visit"
            value={
              guestHistory.lastVisitDate
                ? formatShortDate(guestHistory.lastVisitDate)
                : 'None yet'
            }
          />
          <DetailRow
            label="Visits"
            value={
              guestHistory.priorVisits > 0
                ? String(guestHistory.priorVisits)
                : visitHistoryCountLabel(guestHistory, guestHistoryBusiness)
            }
          />
          {bookingSourceLabel(booking.source) ? (
            <DetailRow label="Source" value={bookingSourceLabel(booking.source)!} />
          ) : null}
          {booking.checked_in_at ? (
            <DetailRow label="Checked in" value={formatTimelineEventTime(booking.checked_in_at)} />
          ) : null}
          {booking.created_at ? (
            <DetailRow
              label="Created"
              value={formatTimelineEventTime(booking.created_at)}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Copy booking reference"
            onPress={() => void copyReference()}
            style={styles.detailRow}>
            <Text variant="bodySmall" tone="muted">
              Reference
            </Text>
            <Text variant="bodyMedium" color={colors.brand} style={styles.detailValue}>
              {copiedRef ? 'Copied ✓' : `#${booking.id.slice(0, 8)}`}
            </Text>
          </Pressable>
        </View>

      </CollapsibleCard>

      {/* Notes — inline-editable booking notes + persistent customer notes & tags.
          animateLayout off: the fields grow on focus, and a height tween there
          fights the keyboard/scroll and strands a white gap (Android/Fabric). */}
      <CollapsibleCard
        title="Notes"
        summary={hasNotes ? 'Added' : 'None'}
        animateLayout={false}>
        <BookingNotesSection
          booking={booking}
          isTable={isTable}
          readOnly={policy.viewOnly}
          customerReadOnly={policy.linked}
          // The booking's own notes save through the booking (refused on a look-only one); the
          // client's notes and tags do not.
          bookingReadOnly={diaryLocked}
        />
      </CollapsibleCard>

      {/* Guest history — other visits, lazy-loaded on first expand. A partner's
          guest's visits are read at the partner's venue (web `historyVenueId`). */}
      {booking.guest_id ? (
        <CollapsibleCard title="Client history" lazy>
          {linked ? (
            <LinkedGuestHistoryBody
              guestId={booking.guest_id}
              currentBookingId={booking.id}
              guest={booking.guest}
              linked={linked}
              canRebook={policy.canRebook}
              leaveTo={leaveTo}
            />
          ) : (
            <GuestHistoryBody guestId={booking.guest_id} currentBookingId={booking.id} leaveTo={leaveTo} />
          )}
        </CollapsibleCard>
      ) : null}

      {/* Compliance — requirement states + guest records (feature-flagged). A
          partner's booking reads its state through the link, read only; the
          route answers with a note when the link does not share the person's
          details or the owner does not use compliance (web parity: the card is
          always drawn and the route says no). */}
      {linked ? (
        <LinkedComplianceSection bookingId={booking.id} />
      ) : complianceEnabled ? (
        <ComplianceCard
          bookingId={booking.id}
          guestId={booking.guest?.id ?? booking.guest_id}
          guestEmail={guestEmail}
          guestPhone={guestPhone}
        />
      ) : null}

      {/* Treatment records (web plan §9): straight after Compliance. The editor is a pushed
          screen, so a sheet host closes itself as it opens. */}
      {treatmentRecordsShown && treatmentGuestId ? (
        <TreatmentRecordCard
          bookingId={booking.id}
          guestId={treatmentGuestId}
          linked={Boolean(linked)}
          onNavigate={onLeave}
        />
      ) : treatmentRecordsOffer ? (
        <TreatmentRecordsOfferCard offer={treatmentRecordsOffer} />
      ) : null}

      {/* Payments & confirmation — deposit state, actions, resend (web parity) */}
      <BookingPaymentsCard
        booking={booking}
        view={view}
        openedAt={openedAt}
        openTakePayment={openTakePayment}
        openRefund={openRefund}
        setDepositTarget={setDepositTarget}
        resend={resend}
        resendArmed={resendArmed}
        handleResend={handleResend}
      />

      {/* Records: the guest's documents and photos, the same card the contact
          screen shows. They belong to the person, not this booking, so every
          booking for the guest shows the same files (web 2026-09-05). */}
      {guestProfileId ? (
        <DocumentsSection
          guestId={guestProfileId}
          collapsible
          // A partner's guest's files live under the partner's venue; a
          // view-only link may look but not add, and removing one needs the
          // full management grant (web gates the DELETE with the same rule it
          // uses for cancelling their booking).
          ownerVenueId={linked?.venueId ?? null}
          ownerVenueName={linked?.venueName ?? null}
          readOnly={!policy.canEdit}
          canDelete={policy.canCancel}
        />
      ) : null}

      {/* Refund banner — cancelled booking that still holds a deposit (web parity) */}
      {showRefundBanner ? (
        <Card>
          <View style={styles.cardStack}>
            <Text variant="overline" tone="muted">
              {paidInFull ? 'Payment refund' : 'Deposit refund'}
            </Text>
            <Text variant="bodyMedium">
              {depositLabel ?? formatDeposit(booking.deposit_amount_pence)}
              {shownDepositStatus ? ` · ${shownDepositStatus}` : ''}
            </Text>
            {booking.cancellation_deadline ? (
              <Text variant="caption" tone="muted">
                Client could self-cancel until{' '}
                {formatTimelineEventTime(booking.cancellation_deadline)}
              </Text>
            ) : null}
            {showCashToSettle ? (
              <CashDepositPanel booking={booking} guestName={guestName} onDecideLater={() => setCashDecidedLater(true)} />
            ) : booking.deposit_status === 'Paid' && canChange ? (
              <Button
                label={paidInFull ? 'Refund payment' : 'Refund deposit'}
                variant="danger"
                fullWidth
                onPress={() =>
                  setDepositTarget({
                    id: booking.id,
                    guestName,
                    amountPence: booking.deposit_amount_pence,
                    status: booking.deposit_status,
                    paidInFull,
                    currency: money.currency,
                    paidInCash: booking.deposit_taken_in_cash === true,
                  })
                }
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      {/* Permanent delete — cancelled bookings only (web "Remove from diary");
          a partner's needs the full grant, as the route requires. Never offered
          for a booking holding payment records (`can_delete: false`). */}
      {isCancelled && canCancelBooking && booking.can_delete !== false ? (
        <Card>
          <View style={styles.cardStack}>
            <Text variant="overline" tone="danger">
              Remove from diary
            </Text>
            <Text variant="bodySmall" tone="muted">
              Permanently delete this cancelled booking and its communications log. This can&apos;t
              be undone.
            </Text>
            <Button
              label={deleteArmed ? 'Tap to confirm delete' : 'Delete permanently'}
              variant="danger"
              fullWidth
              loading={deleteBooking.isPending}
              onPress={handleDelete}
            />
          </View>
        </Card>
      ) : null}

      {/* SMS / Email the guest — composer + sent log (web parity) */}
      <MessageGuestSection booking={booking} readOnly={policy.viewOnly} />

      {/* Activity timeline */}
      {timelineEvents.length > 0 ? (
        <CollapsibleCard
          title="Activity"
          summary={`${timelineEvents.length} ${timelineEvents.length === 1 ? 'event' : 'events'}`}>
          <View style={styles.timeline}>
            {timelineEvents.map((event) => (
              <View key={event.id} style={styles.timelineRow}>
                <View style={styles.timelineMarker}>
                  <View style={[styles.timelineDot, { backgroundColor: colors.accent }]} />
                </View>
                <View style={styles.timelineBody}>
                  <Text variant="bodySmall">{event.title}</Text>
                  {event.detail ? (
                    <Text variant="caption" tone="muted">
                      {event.detail}
                    </Text>
                  ) : null}
                  <Text variant="caption" tone="muted">
                    {formatTimelineEventTime(event.created_at)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </CollapsibleCard>
      ) : null}

      {/* Confirming attendance on a Pending booking is a promotion, so it can
          trip the server's unpaid guard exactly like Accept does. */}
      {acceptUnpaidGuard.sheet}
      {/* A move asks whether to tell the client, in the sheet; a new length says it saved. */}
      <RescheduleSheet
        target={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onLengthChanged={() => toast.success('Length updated.')}
      />
      <ClassSessionMoveSheet target={classMoveTarget} onClose={() => setClassMoveTarget(null)} />
      <ResourceMoveSheet target={resourceMoveTarget} onClose={() => setResourceMoveTarget(null)} />
      <ModifyBookingSheet target={modifyTarget} onClose={() => setModifyTarget(null)} />
      <DepositSheet
        target={depositTarget}
        onClose={() => setDepositTarget(null)}
        onAddCard={() => {
          setDepositTarget(null);
          setAddCardOpen(true);
        }}
      />
      {cardGuestId && addCardOpen ? (
        <BookingAddCardSheet
          onClose={() => setAddCardOpen(false)}
          guestId={cardGuestId}
          bookingId={booking.id}
          clientName={guestName}
          // Hidden contacts: the server still holds them, and answers in words when there are none.
          hasContact={Boolean(guestEmail || guestPhone || contactHidden)}
          businessName={venue?.name ?? null}
          isAdmin={isAdmin}
        />
      ) : null}
      {/* The target only carries WHICH booking is open; the balance and ledger
          rows are fed live from the booking so a refetch (or a payment taken
          moments ago) is reflected without closing and reopening the sheet. */}
      <TakePaymentSheet
        target={
          takePaymentTarget
            ? {
                ...takePaymentTarget,
                balanceDuePence: booking.balance_due_pence ?? null,
                payments: booking.payments ?? [],
              }
            : null
        }
        onClose={() => setTakePaymentTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.base,
  },
  linkedNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
  },
  linkedNoteText: {
    flex: 1,
  },
  heroTime: {
    marginTop: 2,
  },
  quickActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.base,
    paddingTop: spacing.md,
    paddingRight: spacing.sm,
  },
  details: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  detailsDivided: {
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.base,
  },
  detailValue: {
    flexShrink: 1,
    textAlign: 'right',
  },
  timeline: {
    marginTop: spacing.sm,
    gap: spacing.md,
  },
  timelineRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  timelineMarker: {
    width: 12,
    alignItems: 'center',
    paddingTop: 4,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  timelineBody: {
    flex: 1,
    gap: 1,
  },
  cardStack: {
    gap: spacing.sm,
  },
  addonName: {
    flex: 1,
    minWidth: 0,
  },
});
