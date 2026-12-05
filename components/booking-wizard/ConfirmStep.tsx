import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';

import { formatPhoneForDisplay } from '@/lib/phone/e164';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AvailabilityOverrideWarnings } from '@/components/booking-wizard/AvailabilityOverrideControls';
import { ComplianceWarningNotice } from '@/components/compliance/ComplianceWarningNotice';
import { StaffPaymentLinkLines } from '@/components/booking-wizard/StaffPaymentLinkLines';
import { HiddenContactValue } from '@/components/roles/HiddenContact';
import { StaffAddCardSheet } from '@/components/booking-wizard/StaffAddCardSheet';
import { StaffCardConfirmation, staffCardConfirmationView } from '@/components/booking-wizard/StaffCardConfirmation';
import {
  StaffCardRequestControls,
  StaffRequireChargeCheckbox,
} from '@/components/booking-wizard/StaffChargeControls';
import {
  DEFAULT_STAFF_CARD_REQUEST,
  staffCardRequestFields,
  staffCardVenues,
  useStaffCardLookup,
  type StaffCardRequestState,
} from '@/components/booking-wizard/staff-card-request';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import {
  resolveAppointmentServiceOnlineCharge,
  resolveVisitCardHoldTotal,
  resolveVisitChargeTotal,
} from '@/lib/booking/appointment-online-charge';
import { cardHoldFeeFor } from '@/lib/booking/card-hold-fee';
import {
  quoteClient,
  quoteDepositOutcome,
  quoteOfferedCharge,
  visitQuoteItems,
  type BookingQuoteRequest,
} from '@/lib/booking/booking-quote';
import { visitSegmentAddonLine } from '@/lib/booking/review-lines';
import { useBookingQuote } from '@/lib/queries/useBookingQuote';
import {
  chainTotalMinutes,
  chainTotalPence,
  type MultiServiceSegment,
} from '@/lib/booking/multi-service-chain';
import {
  CARD_STATE_WAITING,
  resolveStaffEntityCardHold,
  staffCancelIfNoCardAllowed,
  staffCardHoldFeeLine,
} from '@/lib/booking/card-hold';
import {
  staffDepositCancelOnLine,
  staffDepositDeadlineText,
  staffDepositKeptLine,
  staffDepositOutcome,
  type StaffDepositOutcome,
} from '@/lib/booking/staff-deposit-deadline';
import { formatPence } from '@/lib/format';
import { multiCreatePayload, singleCreatePayload } from '@/lib/booking/confirm-step-payloads';
import { chainSpansPeople, type VisitBusinessPart } from '@/lib/booking/visit-plan';
import { useViewerAccess } from '@/providers/ViewerAccessProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { AppointmentSlot } from '@/types/appointment-availability';
import {
  ANY_AVAILABLE_PRACTITIONER_ID,
  type AppointmentCatalogAddon,
  type AppointmentCatalogVariant,
  type AppointmentServiceOption,
} from '@/types/appointment-catalog';

import type { GuestDetails } from './GuestDetailsStep';
import { useConfirmCreate, type BookingConfirmation } from '@/components/booking-wizard/useConfirmCreate';
import { formatSummaryDate, formatSummaryTime, joinNames } from '@/lib/booking/confirm-summary-format';

type BookingSource = 'phone' | 'walk-in';

type ConfirmStepProps = {
  service: AppointmentServiceOption;
  date: string;
  slot: AppointmentSlot;
  guest: GuestDetails;
  variant?: AppointmentCatalogVariant | null;
  addons?: AppointmentCatalogAddon[];
  /** Staff base-duration override (minutes). */
  durationOverride?: number | null;
  /** Phone bookings are slot-validated server-side; walk-ins skip the gate.
   *  Chosen on the date+time step; shown read-only here. */
  source: BookingSource;
  ownerVenueId?: string | null;
  /**
   * The business the booking is made at when it is not the signed-in one: a linked calendar's
   * (`ownerVenueId`) or a collective partner's. The card line answers for a booking there.
   */
  bookingVenueId?: string | null;
  /**
   * The collective booking form: `ownerVenueId` is then the collective, never a business, so only
   * `bookingVenueId` (a partner member, or null for the signed-in business) names where it is made.
   */
  collectiveForm?: boolean;
  /**
   * The signed-in business. In the collective form, a booking at its own calendar names it to the
   * card line, so the answer is for this business even for a client from another member's records.
   */
  signedInVenueId?: string | null;
  onSuccess: (bookingId: string) => void;
  /**
   * Fires as soon as the booking exists and the confirmation shows (before "View booking"), so the
   * wizard drops its back arrow: back reopened the filled-in review, one tap from a duplicate.
   */
  onConfirmed?: (bookingId: string) => void;
  /** Reset the wizard to step 1 for a back-to-back booking (front-desk flow). */
  onBookAnother?: () => void;
  /** Staff "Require deposit" toggle state (only shown when the service has a deposit). */
  requireDeposit?: boolean;
  onChangeRequireDeposit?: (value: boolean) => void;
  /**
   * A collective calendar guests cannot book (web `staffCalendarNotice`, 2026-10-28): what staff
   * are told about it ("Card payments are not set up at Light 3, so take payment in person").
   */
  staffNotes?: string[];
  /** That calendar's venue cannot take card payments: no deposit or card hold is offered or sent. */
  noCardPayments?: boolean;
  /** True when an existing/known contact was picked — sends `returning_guest`. */
  returningGuest?: boolean;
  /** Default dialling country for phone normalisation (matches the web). */
  phoneDefaultCountry?: string;
  /** Effective venue id — required for the multi-service create endpoint. */
  venueId?: string | null;
  /** When the chosen service is at-home, send the collected client address. */
  collectClientAddress?: boolean;
  /**
   * The full chained segments when this is a multi-service (back-to-back) visit
   * (length > 1). When set, the confirm posts ONE create-multi-service call
   * instead of the single-booking create. null/undefined → single booking.
   */
  multiServiceSegments?: MultiServiceSegment[] | null;
  /**
   * Staff "Override availability" (web #187): the create carries the flag and
   * the confirmation repeats what it overrode.
   */
  overrideAvailability?: boolean;
  /**
   * A visit across businesses (web split-visit plan 7.1): each business with what it asks for
   * online. Two or more: each gets its own deposit and card-hold choice, and any money is asked for
   * through one visit pay link.
   */
  businessParts?: VisitBusinessPart[] | null;
  /** Businesses of the visit that cannot take card payments (collective staff notes). */
  noCardVenueIds?: readonly string[];
  /**
   * On a collective: the business the booking and the client record are made at, when it is not
   * the signed-in one (QA 2026-11-08 DEVICE-F4: staff booked at a partner business without
   * knowing). Shown on the review and the confirmation.
   */
  bookedAtBusiness?: string | null;
  /** The business's time zone: the deposit's "Cancel if not paid by ..." deadline is read in it. */
  timeZone?: string | null;
};


const formatMoney = (pence: number): string => formatPence(pence) ?? 'Unknown';

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="caption" tone="muted" style={styles.rowLabel}>
        {label}
      </Text>
      <Text variant="bodyMedium" style={styles.rowValue}>
        {value}
      </Text>
    </View>
  );
}

/** A picked client's phone or email for someone who may not see it (web roles plan §5.6). */
function HiddenSummaryRow({ label }: { label: string }) {
  return (
    <View style={styles.row}>
      <Text variant="caption" tone="muted" style={styles.rowLabel}>
        {label}
      </Text>
      <HiddenContactValue variant="bodyMedium" label={label} style={styles.rowValue} />
    </View>
  );
}

/** Inline confirmation view shown after a booking is created. */
function BookingConfirmationView({
  confirmation,
  onViewBooking,
  onBookAnother,
  bookedAtBusiness = null,
  onAddCardNow,
}: {
  confirmation: BookingConfirmation;
  onViewBooking: () => void;
  onBookAnother?: () => void;
  bookedAtBusiness?: string | null;
  /** "Add card now" for a client with a record, under Waiting for card or Card not needed. */
  onAddCardNow?: () => void;
}) {
  const { colors } = useTheme();
  const cardOnFile = confirmation.card_on_file ?? null;
  // A deposit or card link went to the guest. A deposit keeps the booking Pending until it is paid
  // (web QA B-9). A card request no longer does (card-on-file-plan §4.9): `card_on_file` says what
  // happened, and only a ticked "Cancel if no card" leaves it waiting.
  const cardHold = Boolean(confirmation.card_hold_requested) || cardOnFile !== null;
  const cardView = cardOnFile
    ? staffCardConfirmationView({
        cardOnFile,
        feePence: confirmation.card_hold_fee_pence ?? null,
        sentTo: confirmation.guest_contact ?? null,
        businessName: bookedAtBusiness,
        paymentUrl: confirmation.payment_url ?? null,
        linkSent: confirmation.payment_link_sent,
      })
    : null;
  // A walk-in with a card hold is booked straight away with the card request open (web QA BKG-A-F9).
  // A deposit waits only when staff left "Cancel if not paid" on and the server could set a
  // deadline; otherwise it is booked now with the deposit still due (deposit-handling plan DH1).
  const depositOutcome = confirmation.deposit_outcome ?? null;
  const depositWord = depositOutcome?.word ?? 'deposit';
  const awaitingPayment = depositOutcome
    ? !depositOutcome.kept
    : !cardOnFile && Boolean(confirmation.payment_url) && !(cardHold && confirmation.walk_in);
  const linkedUrl = confirmation.linked_payment_url ?? null;
  const [copied, setCopied] = useState(false);

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.confirmationContainer}
      showsVerticalScrollIndicator={false}>
      <View style={styles.confirmationHeader}>
        <Text variant="heading">
          {linkedUrl
            ? 'Waiting for payment'
            : cardView
              ? cardView.heading
              : awaitingPayment
                ? cardHold
                  ? CARD_STATE_WAITING
                  : `Waiting for the ${depositWord}`
                : 'Booking confirmed'}
        </Text>
        <Text variant="bodyMedium" tone="muted">
          {linkedUrl
            ? 'The visit stays pending until the client uses the link below.'
            : cardView
              ? cardView.heading === 'Waiting for card'
                ? 'The booking waits for the card, and is cancelled if none is added within 24 hours.'
                : 'The appointment has been created successfully.'
              : awaitingPayment
                ? `${
                    cardHold
                      ? 'The booking is waiting for the client to add a card.'
                      : `The booking stays pending until ${depositWord === 'payment' ? 'the payment is made' : 'the deposit is paid'}.`
                  }${
                    confirmation.guest_contact
                      ? ` Then a confirmation will be sent to ${confirmation.guest_contact}.`
                      : ''
                  }${!cardHold && depositOutcome?.cancelOn ? ` ${staffDepositCancelOnLine(depositOutcome.cancelOn)}` : ''}`
                : depositOutcome?.kept
                  ? staffDepositKeptLine(depositWord)
                  : 'The appointment has been created successfully.'}
        </Text>
      </View>

      <Card>
        <View style={[styles.serviceHeader, { borderBottomColor: colors.border }]}>
          <Text variant="subheading">{confirmation.service_name}</Text>
          <Text variant="bodySmall" tone="muted">
            {confirmation.practitioner_name}
          </Text>
        </View>
        {bookedAtBusiness ? <SummaryRow label="Booked at" value={bookedAtBusiness} /> : null}
        <SummaryRow label="Client" value={confirmation.guest_name} />
        <SummaryRow label="Date" value={confirmation.date_label} />
        <SummaryRow label="Time" value={confirmation.time_label} />

        {linkedUrl ? (
          <View
            style={[styles.depositNotice, { backgroundColor: colors.surface, borderColor: colors.border }]}
            testID="linked-pay-link">
            {/* The lead business sends it when the client has an email or phone (web split-visit plan 6.9). */}
            <Text variant="caption" tone="muted">
              {confirmation.linked_link_sent
                ? 'We sent the client this link to pay each business for the visit in one go. It works for 24 hours. You can copy it here too.'
                : 'Send the client this link to pay each business for the visit in one go. It works for 24 hours.'}
            </Text>
            <Text variant="bodySmall" selectable>
              {linkedUrl}
            </Text>
            <Button
              label={copied ? 'Copied' : 'Copy link'}
              variant="secondary"
              onPress={() => {
                void Clipboard.setStringAsync(linkedUrl).then(() => setCopied(true));
              }}
            />
          </View>
        ) : cardOnFile ? (
          <StaffCardConfirmation
            cardOnFile={cardOnFile}
            feePence={confirmation.card_hold_fee_pence ?? null}
            sentTo={confirmation.guest_contact ?? null}
            businessName={bookedAtBusiness}
            paymentUrl={confirmation.payment_url ?? null}
            linkSent={confirmation.payment_link_sent}
            onAddCardNow={onAddCardNow}
          />
        ) : confirmation.card_hold_requested ? (
          // An older server, which says only that a card request went.
          <View style={[styles.depositNotice, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text variant="bodySmall" tone="brand">
              {CARD_STATE_WAITING}
              {confirmation.card_hold_fee_pence != null && confirmation.card_hold_fee_pence > 0
                ? `. ${staffCardHoldFeeLine(confirmation.card_hold_fee_pence)}.`
                : ''}
            </Text>
            <StaffPaymentLinkLines
              cardHold
              paymentUrl={confirmation.payment_url}
              linkSent={confirmation.payment_link_sent}
              walkIn={Boolean(confirmation.walk_in)}
              cancelIfNoCard={confirmation.cancel_if_no_card}
            />
          </View>
        ) : confirmation.requires_deposit || confirmation.payment_url ? (
          <View style={[styles.depositNotice, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text variant="bodySmall" tone="brand">
              {confirmation.deposit_amount_pence != null && confirmation.deposit_amount_pence > 0
                ? `${depositWord === 'payment' ? 'Payment' : 'Deposit'} required: ${formatMoney(confirmation.deposit_amount_pence)}`
                : `${depositWord === 'payment' ? 'Payment' : 'Deposit'} requested`}
            </Text>
            {/* What happens if it is not paid is said in the heading above, so not again here. */}
            {confirmation.payment_url ? (
              <StaffPaymentLinkLines
                cardHold={false}
                paymentUrl={confirmation.payment_url}
                linkSent={confirmation.payment_link_sent}
                walkIn={Boolean(confirmation.walk_in)}
                depositWord={depositWord}
              />
            ) : null}
          </View>
        ) : null}

        {confirmation.cancellation_notice_hours != null && confirmation.cancellation_notice_hours > 0 ? (
          <Text variant="caption" tone="muted" style={styles.cancellationNote}>
            Cancellation notice: {confirmation.cancellation_notice_hours}h before appointment.
          </Text>
        ) : null}
      </Card>

      <ComplianceWarningNotice warnings={confirmation.compliance_warnings} onCapture={onViewBooking} />
      {confirmation.availability_override_warnings ? (
        <AvailabilityOverrideWarnings warnings={confirmation.availability_override_warnings} />
      ) : null}

      <View style={styles.confirmationActions}>
        <Button label="View booking" fullWidth onPress={onViewBooking} />
        {onBookAnother ? (
          <Button
            label="Book another"
            variant="secondary"
            fullWidth
            onPress={onBookAnother}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}

/** Step 5 — review the summary and submit the appointment. */
export function ConfirmStep({
  service,
  date,
  slot,
  guest,
  variant = null,
  addons = [],
  durationOverride = null,
  source,
  ownerVenueId,
  onSuccess,
  onConfirmed,
  onBookAnother,
  requireDeposit: requireDepositProp = false,
  onChangeRequireDeposit,
  staffNotes = [],
  noCardPayments = false,
  returningGuest = false,
  phoneDefaultCountry = 'GB',
  venueId,
  collectClientAddress = false,
  multiServiceSegments = null,
  overrideAvailability = false,
  businessParts = null,
  bookedAtBusiness = null,
  bookingVenueId = null,
  collectiveForm = false,
  signedInVenueId = null,
  noCardVenueIds = [],
  timeZone = null,
}: ConfirmStepProps) {
  const { colors } = useTheme();
  // A picked client's phone and email read "Hidden" for someone whose contact switch is off; the
  // booking takes them from the client (guest_id) on the server.
  const { canSeeClientContact } = useViewerAccess();
  const pickedContactHidden = !canSeeClientContact && Boolean(guest.guest_id);
  const { createBooking, createMultiService, confirmation, complianceError, submitError, checkingCreate, confirm } =
    useConfirmCreate({ onConfirmed });
  const isMultiService = (multiServiceSegments?.length ?? 0) > 1;
  const first_name = guest.first_name.trim();
  const last_name = guest.last_name.trim();
  const fullName = [first_name, last_name].filter(Boolean).join(' ');
  /**
   * The card line (web card-on-file-plan §6.2), and "Cancel if not paid by ..." under Require
   * deposit (web deposit-handling plan DH1): declared here because the server's quote is asked with
   * them.
   */
  const [cardRequest, setCardRequest] = useState<StaffCardRequestState>(DEFAULT_STAFF_CARD_REQUEST);
  const [cancelIfUnpaid, setCancelIfUnpaid] = useState(true);

  // For "Any available" rows the booking targets the slot's real practitioner.
  const practitionerId =
    service.practitionerId === ANY_AVAILABLE_PRACTITIONER_ID
      ? slot.practitioner_id
      : service.practitionerId;
  const practitionerName =
    service.practitionerId === ANY_AVAILABLE_PRACTITIONER_ID
      ? slot.practitioner_name
      : service.practitionerName;

  const addonsPrice = addons.reduce((sum, a) => sum + a.additional_price_pence, 0);
  const addonsDuration = addons.reduce((sum, a) => sum + a.additional_duration_minutes, 0);
  const basePrice = (variant ? variant.price_pence : service.pricePence) ?? 0;
  const baseDuration =
    durationOverride ?? (variant ? variant.duration_minutes : service.durationMinutes);
  // An option without its own fee takes the service's, as the server does (web
  // service-variant.ts) and as the group and multi-service flows here already do.
  // Reading the option alone left a card-hold service with options showing no card
  // line at all (found on the phone 2026-11-18).
  const baseDeposit = (variant ? variant.deposit_pence : null) ?? service.depositPence;
  /**
   * The server's quote (web codebase standards plan P4.2): the times, prices, charges and deposit
   * wording below come from it when it is here. Until then, and on a server without it, the local
   * rules below stand, as they always have. A visit across businesses is not quoted (its one
   * checkout keeps its own rules), so it keeps the local figures.
   */
  const acrossBusinesses = isMultiService && (businessParts?.length ?? 0) >= 2;
  const quoteRequest: BookingQuoteRequest | null = acrossBusinesses
    ? null
    : {
        date,
        mode: isMultiService ? 'visit' : 'single',
        source,
        staff_charge: {
          require_deposit: requireDepositProp && !noCardPayments && source !== 'walk-in',
          require_card_hold: cardRequest.requestCard,
          cancel_if_no_card: cardRequest.cancelIfNoCard,
          cancel_if_unpaid: cancelIfUnpaid,
        },
        ...(ownerVenueId ? { owner_venue_id: ownerVenueId } : {}),
        ...(overrideAvailability ? { override_availability: true } : {}),
        client: quoteClient({ email: guest.email, phone: guest.phone, guest_id: guest.guest_id }),
        items: isMultiService
          ? visitQuoteItems(multiServiceSegments!)
          : [
              {
                service_id: service.serviceId,
                ...(variant ? { variant_id: variant.id } : {}),
                calendar_id: practitionerId,
                start: slot.start_time.slice(0, 5),
                ...(durationOverride != null ? { custom_duration_minutes: durationOverride } : {}),
                ...(addons.length ? { addon_ids: addons.map((a) => a.id) } : {}),
              },
            ],
      };
  const { quote } = useBookingQuote(quoteRequest);
  // A multi-service visit totals across all chained segments; a single booking
  // totals just this service (+ its add-ons).
  const totalPrice = quote
    ? quote.totals.price_pence
    : isMultiService
      ? chainTotalPence(multiServiceSegments!)
      : basePrice + addonsPrice;
  const totalDuration = quote
    ? quote.totals.duration_minutes
    : isMultiService
      ? chainTotalMinutes(multiServiceSegments!)
      : baseDuration + addonsDuration;
  /**
   * What this booking asks for online, across the WHOLE visit.
   *
   * This used to be `baseDeposit > 0` on the selected service alone, which was
   * wrong twice over. On a chain it read only the first segment, so a visit
   * whose deposit sat on the second service showed no control at all and could
   * not be booked without charging; when it did show, the amount was the first
   * service's rather than the visit's. And keying off `deposit_pence` skipped
   * `full_payment` services entirely, because they carry their amount in
   * `price_pence`: staff had no way to take a pay-in-full booking without
   * charging for it.
   *
   * Card-hold fees stay out of this total. No money is due at booking for them
   * and they have their own toggle.
   */
  const singleChargeFields = {
    price_pence: basePrice,
    deposit_pence: baseDeposit,
    payment_requirement: service.paymentRequirement,
    // A card hold set as a percentage is of the price plus the add-ons chosen (web plan PF2).
    card_hold_fee_percent: service.cardHoldFeePercent,
  };
  const singleCharge = resolveAppointmentServiceOnlineCharge(singleChargeFields, addonsPrice);
  const visitCharge = quote
    ? quoteOfferedCharge(quote)
    : isMultiService
    ? resolveVisitChargeTotal(multiServiceSegments!)
    : {
        amountPence:
          singleCharge && singleCharge.chargeLabel !== 'card_hold' ? singleCharge.amountPence : 0,
        chargeLabel:
          singleCharge?.chargeLabel === 'full_payment'
            ? ('full_payment' as const)
            : ('deposit' as const),
      };
  // A collective calendar whose venue cannot take cards: nothing is asked for online, since the
  // booking route refuses a charge there. Staff take payment in person, as its note says.
  const hasDeposit = visitCharge.amountPence > 0 && !noCardPayments;
  const requireDeposit = requireDepositProp && !noCardPayments;
  const chargeNoun = visitCharge.chargeLabel === 'full_payment' ? 'payment' : 'deposit';

  // Card hold (spec §7.6/D6): default on, walk-ins included. On a single
  // booking the fee is the (variant-adjusted) deposit_pence column, add-ons
  // excluded, or a percentage of the price plus add-ons when the service sets
  // one; it REPLACES "Require deposit": a single service resolves to one charge
  // or the other, never both.
  //
  // A chain can carry both at once, so it totals its hold segments and shows
  // both controls. Sending nothing here used to leave the route's default (on)
  // standing, which meant a chain containing one card-hold service always held
  // a card and staff had no way to say otherwise.
  const chainCardHoldPence = isMultiService
    ? quote
      ? quote.card_hold.fee_pence
      : resolveVisitCardHoldTotal(multiServiceSegments!)
    : 0;
  const entityCardHold = quote
    ? quote.card_hold.required && quote.card_hold.fee_pence > 0
      ? { feePence: quote.card_hold.fee_pence }
      : null
    : isMultiService
    ? chainCardHoldPence > 0
      ? { feePence: chainCardHoldPence }
      : null
    : resolveStaffEntityCardHold({
        paymentRequirement: service.paymentRequirement,
        feePerUnitPence: cardHoldFeeFor(singleChargeFields, addonsPrice),
      });
  /**
   * The card line (web card-on-file-plan §6.2): a card on file found for a picked client protects
   * the booking; otherwise "Send a card request" (on by default, C2) and the optional "Cancel if no
   * card is added within 24 hours". Where the business cannot take card payments nothing is asked
   * for and the create says "no hold" outright.
   */
  const [addCardOpen, setAddCardOpen] = useState(false);
  const byBusinessVisit = isMultiService && (businessParts?.length ?? 0) >= 2;
  // The collective form's `ownerVenueId` is the collective: looking the card up there was refused,
  // so no saved card showed and "Add card now" was withheld (2026-11-19). A booking at the signed-in
  // business names that business, so a client from another member's records is answered for it.
  const { lookupVenueId, partnerVenueId } = staffCardVenues({
    collectiveForm,
    bookingVenueId,
    ownerVenueId,
    signedInVenueId,
  });
  const cardLookup = useStaffCardLookup(
    guest.guest_id,
    Boolean(entityCardHold) && !noCardPayments && !byBusinessVisit,
    lookupVenueId,
  );
  const cardNotPossible = noCardPayments || cardLookup.canTakeCards === false;
  // No card hold where the venue cannot take cards.
  const staffCardHold = cardNotPossible ? null : entityCardHold;
  const tickAllowed =
    source !== 'walk-in' &&
    (staffCancelIfNoCardAllowed({ walkIn: false, email: guest.email, phone: guest.phone }) || pickedContactHidden);
  const cardFields = entityCardHold
    ? staffCardRequestFields(cardRequest, {
        cardFound: cardLookup.card !== null,
        tickAllowed,
        notPossible: cardNotPossible,
      })
    : null;
  /**
   * A visit across businesses (web 7.1): each business's own deposit and card-hold choice, off until
   * ticked, as the single choices are. A business that cannot take cards is offered neither.
   */
  const byBusiness = isMultiService && (businessParts?.length ?? 0) >= 2 ? businessParts! : null;
  const [depositByVenue, setDepositByVenue] = useState<Record<string, boolean>>({});
  // "Send a card request" for each business: on by default (C2), as the single switch is.
  const [holdByVenue, setHoldByVenue] = useState<Record<string, boolean>>({});
  const holdOn = (venueId: string) => holdByVenue[venueId] ?? true;
  const partTakesCards = (part: VisitBusinessPart) => !noCardVenueIds.includes(part.venueId);
  /**
   * What the summary says is taken now, and the no-show fee it secures: only what staff have ticked
   * (each business's own ticks on a visit across businesses). Found 2026-11-04 on the phone: "Pay
   * now £30.00" beside an unticked "Require payment", where nothing would be taken. The amounts
   * stay on the toggles themselves.
   */
  const tickedParts = byBusiness
    ? byBusiness.filter((p) => partTakesCards(p) && p.depositPence > 0 && Boolean(depositByVenue[p.venueId]))
    : [];
  const chargeNowPence =
    source === 'walk-in'
      ? 0
      : byBusiness
        ? tickedParts.reduce((sum, p) => sum + p.depositPence, 0)
        : hasDeposit && requireDeposit
          ? visitCharge.amountPence
          : 0;
  const chargeNowNoun = byBusiness
    ? tickedParts.every((p) => p.chargeLabel === 'deposit')
      ? 'deposit'
      : 'payment'
    : chargeNoun;
  const holdNowPence = byBusiness
    ? byBusiness.reduce(
        (sum, p) => (partTakesCards(p) && p.holdPence > 0 ? sum + p.holdPence : sum),
        0,
      )
    : staffCardHold
      ? staffCardHold.feePence
      : 0;
  /**
   * "Cancel if not paid by ..." under Require deposit (web deposit-handling plan DH1, DH2, DH5): on
   * by default. The deadline is the earlier of 24 hours from now or 2 hours before the (first)
   * start, in the business's time zone; under 2 hours to go there is no choice and the booking is
   * kept. Not on a visit across businesses (its one checkout keeps its own rules), nor on a visit
   * that also holds a card, whose deposit parts keep their old rule on the server.
   */
  const depositChoiceApplies = !byBusiness && !(isMultiService && chainCardHoldPence > 0);
  const firstStart = isMultiService
    ? [...multiServiceSegments!].map((s) => s.startTime.slice(0, 5)).sort()[0] ?? null
    : slot.start_time;
  // The server's deadline when quoted (null under 2 hours to go, as the local rule says).
  const depositDeadlineText = quote
    ? quote.deposit.deadline_text
    : staffDepositDeadlineText({ date, time: firstStart, timeZone });
  const clientReachable = Boolean(guest.email.trim() || guest.phone.trim()) || pickedContactHidden;
  const depositSent = hasDeposit && requireDeposit && source !== 'walk-in';
  /** What the confirmation says about the deposit: the server's quote, else worked out as it works it out. */
  const depositOutcomeNow = (): StaffDepositOutcome | null =>
    depositChoiceApplies && depositSent
      ? (quote ? quoteDepositOutcome(quote) : null) ??
        staffDepositOutcome({
          cancelIfUnpaid,
          reachable: clientReachable,
          // Read again at the create: the form may have been open a while.
          deadlineText: staffDepositDeadlineText({ date, time: firstStart, timeZone }),
          word: chargeNoun,
        })
      : null;
  const spansPeople = isMultiService && chainSpansPeople(multiServiceSegments!);
  const peopleLabel = spansPeople
    ? joinNames([...new Set(multiServiceSegments!.map((s) => s.practitionerName).filter(Boolean))])
    : null;

  // A deposit ticked for a calendar that can take one is turned off here (web resets it), so going
  // back to that calendar does not quietly ask for it again.
  useEffect(() => {
    if (noCardPayments && requireDepositProp) onChangeRequireDeposit?.(false);
  }, [noCardPayments, requireDepositProp, onChangeRequireDeposit]);

  // The web folds the appointment's free-text comment into `dietary_notes`
  // (DetailsStep maps "Comments or requests" → dietary_notes). Mirror that: the
  // mobile "Comments or requests" box is that field, so it must NOT be silently
  // dropped — send it under `dietary_notes` like the web.
  const comment = (guest.special_requests ?? '').trim();

  const buildPayload = () =>
    singleCreatePayload({
      date, slot, first_name, last_name, guest, phoneDefaultCountry, practitionerId, service, variant, addons,
      durationOverride, comment, cardFields, depositSent, cancelIfUnpaid, returningGuest, overrideAvailability,
      source, ownerVenueId, collectClientAddress,
    });

  /** Build the create-multi-service body from the chained segments. */
  const buildMultiPayload = () =>
    multiCreatePayload({
      venueId, date, first_name, last_name, guest, phoneDefaultCountry, comment, source, multiServiceSegments,
      byBusiness, partTakesCards, depositByVenue, holdOn, requireDeposit, depositChoiceApplies, depositSent,
      cancelIfUnpaid, cardFields, overrideAvailability, collectClientAddress,
    });

  const handleConfirm = () =>
    confirm({
      bookedAtBusiness, buildMultiPayload, buildPayload, cardFields, chainCardHoldPence, chargeNoun, date,
      depositChoiceApplies, depositOutcomeNow, depositSent, first_name, fullName, guest, isMultiService,
      last_name, multiServiceSegments, partnerVenueId, peopleLabel, phoneDefaultCountry, practitionerId,
      practitionerName, service, slot, source, staffCardHold, timeZone, variant,
    });

  // Show inline confirmation once booking is created.
  if (confirmation) {
    // The record the create booked (a partner's booking makes its own record there), else the
    // picked client. A client picked from another member's records has no record at the signed-in
    // business, so the desk screens refused it ("We couldn't find that client", 2026-11-19).
    const confirmedGuestId = confirmation.guest_id ?? guest.guest_id;
    return (
      <>
        <BookingConfirmationView
          confirmation={confirmation}
          onViewBooking={() => onSuccess(confirmation.booking_id)}
          onBookAnother={onBookAnother}
          bookedAtBusiness={bookedAtBusiness}
          onAddCardNow={confirmedGuestId ? () => setAddCardOpen(true) : undefined}
        />
      <StaffAddCardSheet
        open={addCardOpen}
        onClose={() => setAddCardOpen(false)}
        guestId={confirmedGuestId}
        bookingId={confirmation.booking_id}
        clientFirstName={first_name}
        hasContact={Boolean(guest.email.trim() || guest.phone.trim()) || pickedContactHidden}
        savesWith={cardLookup.addSavesWith}
        businessName={bookedAtBusiness}
        onSaved={cardLookup.refresh}
      />
      </>
    );
  }

  // Create booking is pinned under the scrolling summary: on a long review it sat below the fold.
  return (
    <View style={styles.flex}>
    <ScrollView
      testID="review-scroll"
      style={styles.flex}
      contentContainerStyle={styles.scrollContainer}
      showsVerticalScrollIndicator={false}>
      <Text variant="heading">Review &amp; confirm</Text>
      <Card>
        <View style={[styles.serviceHeader, { borderBottomColor: colors.border }]}>
          <Text variant="subheading">
            {isMultiService
              ? `${multiServiceSegments!.length} services`
              : `${service.serviceName}${variant ? ` · ${variant.name}` : ''}`}
          </Text>
          <Text variant="bodySmall" tone="muted">
            {totalDuration} min · {peopleLabel ?? practitionerName}
          </Text>
        </View>
        {isMultiService ? (
          <View style={[styles.addonsBlock, { borderTopColor: 'transparent', paddingTop: 0 }]}>
            {multiServiceSegments!.map((seg, i) => {
              // Its add-ons under it, as single Review shows them, so the lines add up (27 Nov 2026).
              const addonLine = visitSegmentAddonLine(seg, i, quote);
              return (
                <View key={`${seg.serviceId}-${i}`}>
                  <View style={styles.addonLine}>
                    <Text variant="bodySmall" style={styles.segmentName}>
                      {formatSummaryTime(seg.startTime)} · {seg.serviceName}
                      {spansPeople && seg.practitionerName ? ` with ${seg.practitionerName}` : ''}
                    </Text>
                    {seg.pricePence != null ? (
                      <Text variant="bodySmall" tone="muted">
                        {formatMoney(seg.pricePence)}
                      </Text>
                    ) : null}
                  </View>
                  {addonLine ? (
                    <View style={[styles.addonLine, styles.segmentAddon]} testID={`confirm-segment-addons-${i}`}>
                      <Text variant="caption" tone="muted" style={styles.segmentName}>{`Add-ons: ${addonLine.label}`}</Text>
                      {addonLine.pence > 0 ? <Text variant="caption" tone="muted">{`+${formatMoney(addonLine.pence)}`}</Text> : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
        {bookedAtBusiness ? (
          <>
            <SummaryRow label="Booked at" value={bookedAtBusiness} />
            <Text variant="caption" tone="muted" testID="confirm-booked-at-note">
              {`The booking and the client's details are saved at ${bookedAtBusiness}.`}
            </Text>
          </>
        ) : null}
        <SummaryRow label="Date" value={formatSummaryDate(date)} />
        {!isMultiService ? (
          <SummaryRow label="Time" value={formatSummaryTime(slot.start_time)} />
        ) : null}
        <SummaryRow label="Client" value={fullName || 'Not given'} />
        {pickedContactHidden ? (
          <>
            <HiddenSummaryRow label="Phone" />
            <HiddenSummaryRow label="Email" />
          </>
        ) : (
          <>
            {guest.phone.trim() ? <SummaryRow label="Phone" value={formatPhoneForDisplay(guest.phone)} /> : null}
            {guest.email.trim() ? <SummaryRow label="Email" value={guest.email.trim()} /> : null}
          </>
        )}
        {comment ? <SummaryRow label="Comments" value={comment} /> : null}

        {addons.length > 0 && !isMultiService ? (
          <View style={[styles.addonsBlock, { borderTopColor: colors.border }]}>
            <Text variant="caption" tone="muted">
              Add-ons
            </Text>
            {addons.map((addon) => (
              <View key={addon.id} style={styles.addonLine}>
                <Text variant="bodySmall">{addon.name}</Text>
                {addon.additional_price_pence > 0 ? (
                  <Text variant="bodySmall" tone="muted">
                    +{formatMoney(addon.additional_price_pence)}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {totalPrice > 0 ? (
          <View style={[styles.totalRow, { borderTopColor: colors.border }]}>
            <Text variant="label">Total</Text>
            <Text variant="label" tone="brand">
              {formatMoney(totalPrice)}
            </Text>
          </View>
        ) : null}
        {/* Money now and the no-show fee are separate lines: a chain can owe
            both, and labelling one total "No-show fee" because a hold exists
            somewhere in the visit would misstate what is being collected. */}
        {chargeNowPence > 0 ? (
          <View style={styles.depositRow} testID="confirm-charge-now">
            <Text variant="caption" tone="muted">
              {chargeNowNoun === 'payment' ? 'Pay now' : 'Deposit'}
            </Text>
            <Text variant="bodySmall">{formatMoney(chargeNowPence)}</Text>
          </View>
        ) : null}
        {holdNowPence > 0 ? (
          <View style={styles.depositRow} testID="confirm-hold-now">
            <Text variant="caption" tone="muted">
              {!byBusiness && quote?.card_hold.percent_label
                ? `No-show fee (${quote.card_hold.percent_label})`
                : 'No-show fee'}
            </Text>
            <Text variant="bodySmall">{formatMoney(holdNowPence)}</Text>
          </View>
        ) : null}
      </Card>

      {/* A collective calendar guests cannot book: what staff need to know about it. */}
      {staffNotes.length > 0 ? (
        <View style={[styles.staffNotes, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
          {staffNotes.map((note) => (
            <Text key={note} variant="bodySmall" color={colors.warning}>
              {note}
            </Text>
          ))}
        </View>
      ) : null}

      {byBusiness ? (
        // Each business's own deposit and card hold (web split-visit plan 7.1).
        <View style={styles.businessCharges} testID="staff-charges-by-business">
          {byBusiness
            .filter((p) => partTakesCards(p) && ((p.depositPence > 0 && source !== 'walk-in') || p.holdPence > 0))
            .map((p) => (
              <View key={p.venueId} style={[styles.businessCharge, { borderColor: colors.border }]}>
                <Text variant="label">{p.name}</Text>
                {p.holdPence > 0 ? (
                  <StaffCardRequestControls
                    walkIn={source === 'walk-in'}
                    value={{ requestCard: holdOn(p.venueId), cancelIfNoCard: false, dontUseCard: false }}
                    onChange={(next) => setHoldByVenue((prev) => ({ ...prev, [p.venueId]: next.requestCard }))}
                    feePence={p.holdPence}
                    tickAllowed={false}
                  />
                ) : null}
                {p.depositPence > 0 && source !== 'walk-in' ? (
                  <StaffRequireChargeCheckbox
                    checked={Boolean(depositByVenue[p.venueId])}
                    onChange={(next) => setDepositByVenue((prev) => ({ ...prev, [p.venueId]: next }))}
                    chargeLabel={p.chargeLabel}
                    amountPence={p.depositPence}
                    hasContact={Boolean(guest.email.trim() || guest.phone.trim()) || pickedContactHidden}
                  />
                ) : null}
              </View>
            ))}
        </View>
      ) : null}

      {entityCardHold && !byBusiness ? (
        <StaffCardRequestControls
          walkIn={source === 'walk-in'}
          value={cardRequest}
          onChange={setCardRequest}
          feePence={entityCardHold.feePence}
          foundCard={cardLookup.card}
          notPossible={cardNotPossible}
          businessName={bookedAtBusiness}
          tickAllowed={tickAllowed}
          // At a partner's business the card must be saved for the client record the booking makes
          // there, so "Add card now" waits for the confirmation (it then targets that record).
          onAddCardNow={guest.guest_id && !cardNotPossible && !partnerVenueId ? () => setAddCardOpen(true) : undefined}
        />
      ) : null}

      {hasDeposit && source !== 'walk-in' && onChangeRequireDeposit && !byBusiness ? (
        <StaffRequireChargeCheckbox
          checked={requireDeposit}
          onChange={onChangeRequireDeposit}
          chargeLabel={visitCharge.chargeLabel}
          amountPence={visitCharge.amountPence}
          hasContact={clientReachable}
          cancelIfUnpaid={cancelIfUnpaid}
          onCancelIfUnpaidChange={depositChoiceApplies ? setCancelIfUnpaid : undefined}
          cancelDeadlineText={depositDeadlineText}
        />
      ) : null}

      {complianceError ? (
        <View style={[styles.complianceBlock, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text variant="bodySmall" tone="danger">
            {complianceError}
          </Text>
          <Text variant="caption" tone="muted">
            Collect the required record or send the form, then try again.
          </Text>
        </View>
      ) : null}

    </ScrollView>
      <View style={[styles.createFooter, { borderTopColor: colors.border, backgroundColor: colors.background }]}>
        {submitError ? (
          <Text variant="bodySmall" tone="danger">
            {submitError}
          </Text>
        ) : null}
        <Button
          label={isMultiService ? 'Create visit' : 'Create booking'}
          fullWidth
          loading={createBooking.isPending || createMultiService.isPending || checkingCreate}
          onPress={() => handleConfirm()}
        />
      </View>
      <StaffAddCardSheet
        open={addCardOpen}
        onClose={() => setAddCardOpen(false)}
        guestId={guest.guest_id}
        bookingId={null}
        // Before the booking there is no booking to say where it is: name the business.
        bookingVenueId={lookupVenueId}
        clientFirstName={first_name}
        hasContact={Boolean(guest.email.trim() || guest.phone.trim()) || pickedContactHidden}
        savesWith={cardLookup.addSavesWith}
        businessName={bookedAtBusiness}
        onSaved={cardLookup.refresh}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  segmentName: {
    flex: 1,
  },
  segmentAddon: {
    paddingLeft: spacing.base,
  },
  businessCharges: {
    gap: spacing.sm,
  },
  businessCharge: {
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: spacing.md,
  },
  scrollContainer: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  createFooter: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  confirmationContainer: {
    gap: spacing.lg,
    paddingBottom: spacing.xl,
  },
  confirmationHeader: {
    gap: spacing.xs,
  },
  confirmationActions: {
    gap: spacing.md,
  },
  serviceHeader: {
    gap: 2,
    paddingBottom: spacing.sm,
    marginBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: spacing.base,
    marginBottom: spacing.sm,
  },
  rowLabel: {
    flexShrink: 0,
  },
  rowValue: {
    flexShrink: 1,
    textAlign: 'right',
  },
  addonsBlock: {
    gap: spacing.xs,
    paddingTop: spacing.md,
    marginBottom: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  addonLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.base,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  depositRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  depositNotice: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    padding: spacing.md,
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  cancellationNote: {
    marginTop: spacing.sm,
  },
  complianceBlock: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    padding: spacing.md,
    gap: spacing.md,
  },
  staffNotes: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    padding: spacing.md,
    gap: spacing.xs,
  },
});
