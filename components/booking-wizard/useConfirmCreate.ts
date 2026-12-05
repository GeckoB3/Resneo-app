/**
 * Creating the booking from the staff confirm step (codebase health plan 5.4.6): the create
 * mutations, the confirmation it ends in, the inline errors, and what happens when a create times
 * out (sent again with the same key on a server that books once, else looked for on its day).
 * Moved verbatim from `ConfirmStep.tsx`; the hooks run in the order they did there. `confirm` takes
 * what the step has worked out at the press, so the bodies are built from the form as it stands.
 */
import { useEffect, useRef, useState } from 'react';

import type { GuestDetails } from '@/components/booking-wizard/GuestDetailsStep';
import type { staffCardRequestFields, staffCardVenues } from '@/components/booking-wizard/staff-card-request';
import { ApiError } from '@/lib/api/client';
import { BOOK_ONCE_MAX_RESENDS, BOOK_ONCE_RESEND_DELAY_MS, isCreateInProgress, serverBooksOnceNow } from '@/lib/booking/book-once';
import { parseStaffCreateCardOnFile, type StaffCreateCardOnFile } from '@/lib/booking/card-hold';
import { formatSummaryDate, formatSummaryTime } from '@/lib/booking/confirm-summary-format';
import type { multiCreatePayload, singleCreatePayload } from '@/lib/booking/confirm-step-payloads';
import { findJustCreatedBooking, timedOutCreateNotFoundMessage } from '@/lib/booking/find-just-created-booking';
import type { BookingSource, MultiServiceSegment } from '@/lib/booking/multi-service-chain';
import { staffDepositOutcomeFromServer, type StaffDepositOutcome } from '@/lib/booking/staff-deposit-deadline';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { normalizePhone } from '@/lib/phone/normalize';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { useCreateBooking, type ComplianceBookingWarning } from '@/lib/queries/useCreateBooking';
import { useCreateMultiServiceBooking } from '@/lib/queries/useCreateMultiServiceBooking';
import { accessRefusalMessage } from '@/lib/roles/roles';
import type { AppointmentSlot } from '@/types/appointment-availability';
import type { AppointmentCatalogVariant, AppointmentServiceOption } from '@/types/appointment-catalog';

export interface BookingConfirmation {
  booking_id: string;
  payment_url?: string;
  /**
   * A visit across businesses that asks for money (web 6.9, 8.5): the one link that pays each
   * business. The lead business sends it to the client when they have an email or phone.
   */
  linked_payment_url?: string;
  /** The client gave an email or phone, so the link was sent to them. */
  linked_link_sent?: boolean;
  requires_deposit?: boolean;
  deposit_amount_pence?: number;
  /** Card hold requested at create (§7.6): the confirmation shows the card-request line. */
  card_hold_requested?: boolean;
  card_hold_fee_pence?: number | null;
  /** False when the client has no email or phone, so the link was not sent (web QA BKG-A-F9). */
  payment_link_sent?: boolean;
  /** A walk-in: booked straight away, never cancelled for a missing card (web QA BKG-A-F9). */
  walk_in?: boolean;
  /** Card on file (web card-on-file-plan §10): what the create did; absent from older servers. */
  card_on_file?: StaffCreateCardOnFile | null;
  /** The client record from the create (`guest_id`), so a typed new client can get "Add card now". */
  guest_id?: string;
  /** Staff ticked "Cancel if no card is added within 24 hours". */
  cancel_if_no_card?: boolean;
  /**
   * A staff deposit (web deposit-handling plan DH1, DH2): kept (Booked with it still due) or
   * waiting until a deadline. Worked out at the create, as the web's confirmation does.
   */
  deposit_outcome?: StaffDepositOutcome | null;
  cancellation_notice_hours?: number;
  compliance_warnings?: ComplianceBookingWarning[];
  /** With the override: the engine's reasons, repeated from the 201. */
  availability_override_warnings?: string[];
  service_name: string;
  guest_name: string;
  /** The guest's email, else phone: where the confirmation goes once they pay. */
  guest_contact?: string;
  date_label: string;
  time_label: string;
  practitioner_name: string;
}

/** What the confirm step has worked out, read at the press. */
export interface ConfirmCreateContext {
  bookedAtBusiness: string | null;
  buildMultiPayload: () => ReturnType<typeof multiCreatePayload>;
  buildPayload: () => ReturnType<typeof singleCreatePayload>;
  cardFields: ReturnType<typeof staffCardRequestFields> | null;
  chainCardHoldPence: number;
  chargeNoun: Parameters<typeof staffDepositOutcomeFromServer>[2];
  date: string;
  depositChoiceApplies: boolean;
  depositOutcomeNow: () => StaffDepositOutcome | null;
  depositSent: boolean;
  first_name: string;
  fullName: string;
  guest: GuestDetails;
  isMultiService: boolean;
  last_name: string;
  multiServiceSegments: MultiServiceSegment[] | null;
  partnerVenueId: ReturnType<typeof staffCardVenues>['partnerVenueId'];
  peopleLabel: string | null;
  phoneDefaultCountry: Parameters<typeof normalizePhone>[1];
  practitionerId: string;
  practitionerName: string | null | undefined;
  service: AppointmentServiceOption;
  slot: AppointmentSlot;
  source: BookingSource;
  staffCardHold: { feePence: number } | null;
  timeZone: string | null;
  variant: AppointmentCatalogVariant | null;
}

export function useConfirmCreate({ onConfirmed }: { onConfirmed?: (bookingId: string) => void }) {
  const createBooking = useCreateBooking();
  const createMultiService = useCreateMultiServiceBooking();
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);
  const confirmedBookingId = confirmation?.booking_id ?? null;
  useEffect(() => {
    if (confirmedBookingId) onConfirmed?.(confirmedBookingId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per created booking
  }, [confirmedBookingId]);
  const [complianceError, setComplianceError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const accessToken = useAccessToken();
  /** A create timed out and the app is checking whether it landed anyway. */
  const [checkingCreate, setCheckingCreate] = useState(false);
  /** Resends of this Book press after a timeout; each press starts again at 0. */
  const resendsRef = useRef(0);

  /**
   * A create that timed out (or is still being made): a server that books once replays the booking
   * if it was made, so the same press is sent again with the same key, a few times. An older server
   * would make it twice, so there, and once the resends run out, look for it as before.
   */
  const resendOrReconcile = (resend: () => void, reconcile: () => void) => {
    if (serverBooksOnceNow() && resendsRef.current < BOOK_ONCE_MAX_RESENDS) {
      resendsRef.current += 1;
      setCheckingCreate(true);
      setSubmitError('This is taking longer than usual. Checking whether the booking was made…');
      setTimeout(() => {
        setCheckingCreate(false);
        resend();
      }, BOOK_ONCE_RESEND_DELAY_MS);
      return;
    }
    reconcile();
  };

  const handleCreateError = (error: unknown, onTimeout?: () => void) => {
    const apiError = error instanceof ApiError ? error : null;
    if ((apiError?.status === 408 || isCreateInProgress(error)) && onTimeout) {
      onTimeout();
      return;
    }
    const body = apiError?.body as { error?: string; message?: string } | null | undefined;
    const errorCode = body?.error;
    // Staff are never blocked by compliance (web 2026-09-01): unmet rules come
    // back as `compliance_warnings` on the 201 instead. The 409 remains the
    // helper's contract for the online context, so keep reading it verbatim.
    if (apiError?.status === 409 && errorCode === 'COMPLIANCE_REQUIREMENT_UNMET') {
      hapticWarning();
      const detail = body?.message ?? 'A compliance requirement is unmet for this client.';
      setComplianceError(detail);
      return;
    }
    hapticWarning();
    // Inline (not Alert.alert — a no-op on react-native-web): the message
    // stays visible above the button while the user adjusts and retries. The
    // roles refusals (CONTACT_BELONGS_TO_OTHER_CLIENT, DIARY_VIEW_ONLY) come in
    // the server's words.
    setSubmitError(
      accessRefusalMessage(error) ??
        (apiError ? apiError.message : 'Could not create booking. Please try again.'),
    );
  };

  const confirm = (context: ConfirmCreateContext) => {
    const {
      bookedAtBusiness,
      buildMultiPayload,
      buildPayload,
      cardFields,
      chainCardHoldPence,
      chargeNoun,
      date,
      depositChoiceApplies,
      depositOutcomeNow,
      depositSent,
      first_name,
      fullName,
      guest,
      isMultiService,
      last_name,
      multiServiceSegments,
      partnerVenueId,
      peopleLabel,
      phoneDefaultCountry,
      practitionerId,
      practitionerName,
      service,
      slot,
      source,
      staffCardHold,
      timeZone,
      variant,
    } = context;

    /**
     * A create that timed out may still have been made: the server does not stop
     * because the app stopped waiting (staging, 2026-09-23: "Request timed out…
     * try again" over a booking that existed). Give it a moment, then look for the
     * booking on its day. Found, it is confirmed as made; not found, staff are told
     * to check the calendar first rather than invited to make it twice.
     */
    const reconcileTimedOutCreate = async (time: string, onFound: (bookingId: string) => void) => {
      setCheckingCreate(true);
      setSubmitError('This is taking longer than usual. Checking whether the booking was made…');
      try {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        const found = accessToken
          ? await findJustCreatedBooking({
              accessToken,
              date,
              time,
              practitionerId,
              email: guest.email,
              phone: normalizePhone(guest.phone, phoneDefaultCountry),
              fullName,
              ownerVenueId: partnerVenueId,
            })
          : null;
        if (found) {
          hapticSuccess();
          setSubmitError(null);
          onFound(found);
          return;
        }
        hapticWarning();
        // A partner's diary cannot be searched yet, so not finding it there proves nothing.
        setSubmitError(timedOutCreateNotFoundMessage(Boolean(partnerVenueId), bookedAtBusiness));
      } catch {
        hapticWarning();
        setSubmitError(
          'We could not confirm this booking in time. Check the calendar before trying again, so it is not booked twice.',
        );
      } finally {
        setCheckingCreate(false);
      }
    };

    setComplianceError(null);
    setSubmitError(null);
    resendsRef.current = 0;

    if (isMultiService) {
      // The create-multi-service route requires first + last name (unlike the
      // single create). Guard so staff get an inline prompt, not a raw 400.
      if (!first_name || !last_name) {
        hapticWarning();
        setSubmitError('Enter a first and last name for a multi-service visit.');
        return;
      }
      const multiPayload = buildMultiPayload();
      const sendMulti = (): void => createMultiService.mutate(multiPayload, {
        onSuccess: (res) => {
          hapticSuccess();
          // ── Stripe in-app capture extension point (DEFERRED) ───────────────
          // The multi-service create returns `client_secret` + `stripe_account_id`
          // when a deposit/full payment is owed; the web advances to a Stripe
          // PaymentSheet here. We keep the payment-link model (backend emails the
          // link). Wire `@stripe/stripe-react-native` PaymentSheet here once
          // Stripe Connect is provisioned for the app — see the single-create note.
          const primary = res.primary_booking_id ?? res.booking_ids[0];
          if (!primary) {
            setSubmitError('Could not create booking. Please try again.');
            return;
          }
          // A visit across businesses that asks for money: one pay link for every business (8.5).
          const linkedUrl =
            res.payment_mode === 'linked' ? res.payment_url ?? res.linked_checkout?.payment_url ?? null : null;
          if (linkedUrl) {
            setConfirmation({
              booking_id: primary,
              linked_payment_url: linkedUrl,
              // The server says whether the link went out (review 22 Nov 2026, APP-8). A server that
              // does not say yet: sent only when the form shows an email or mobile, never just
              // because a client was picked (a record with neither gets nothing).
              linked_link_sent:
                typeof res.payment_link_sent === 'boolean'
                  ? res.payment_link_sent
                  : Boolean(guest.email.trim() || guest.phone.trim()),
              cancellation_notice_hours: res.cancellation_notice_hours,
              compliance_warnings: res.compliance_warnings,
              availability_override_warnings: res.availability_override_warnings,
              service_name: `${multiServiceSegments!.length} services`,
              guest_name: fullName,
              date_label: formatSummaryDate(date),
              time_label: formatSummaryTime(multiServiceSegments![0]!.startTime),
              practitioner_name: peopleLabel ?? multiServiceSegments![0]!.practitionerName ?? '',
            });
            return;
          }
          setConfirmation({
            booking_id: primary,
            requires_deposit: res.requires_deposit,
            deposit_amount_pence: res.total_deposit_pence,
            // Card-hold chains (spec D7): pure setup mode shows the card-request
            // notice; a mixed payment_with_setup chain keeps the deposit notice
            // (money IS taken there, so "no payment" copy would mislead).
            card_hold_requested: res.payment_mode === 'setup',
            card_hold_fee_pence: res.card_hold_fee_pence ?? chainCardHoldPence ?? null,
            card_on_file: parseStaffCreateCardOnFile(res.card_on_file),
            guest_id: typeof res.guest_id === 'string' && res.guest_id ? res.guest_id : undefined,
            cancel_if_no_card: Boolean(cardFields?.cancel_if_no_card),
            deposit_outcome:
              res.requires_deposit && res.payment_mode !== 'setup' && !res.card_on_file ? depositOutcomeNow() : null,
            payment_url: res.payment_mode === 'setup' || res.card_on_file ? res.payment_url : undefined,
            payment_link_sent: res.payment_link_sent,
            guest_contact: guest.email.trim() || guest.phone.trim() || undefined,
            walk_in: source === 'walk-in',
            cancellation_notice_hours: res.cancellation_notice_hours,
            // Every segment's unmet requirements, merged by type (`required` first).
            compliance_warnings: res.compliance_warnings,
            availability_override_warnings: res.availability_override_warnings,
            service_name: `${multiServiceSegments!.length} services`,
            guest_name: fullName,
            date_label: formatSummaryDate(date),
            time_label: formatSummaryTime(multiServiceSegments![0]!.startTime),
            practitioner_name: peopleLabel ?? multiServiceSegments![0]!.practitionerName ?? '',
          });
        },
        onError: (error) =>
          handleCreateError(error, () =>
            resendOrReconcile(sendMulti, () =>
              void reconcileTimedOutCreate(multiServiceSegments![0]!.startTime, (bookingId) =>
                setConfirmation({
                  booking_id: bookingId,
                  service_name: `${multiServiceSegments!.length} services`,
                  guest_name: fullName,
                  date_label: formatSummaryDate(date),
                  time_label: formatSummaryTime(multiServiceSegments![0]!.startTime),
                  practitioner_name: multiServiceSegments![0]!.practitionerName ?? '',
                }),
              ),
            ),
          ),
      });
      sendMulti();
      return;
    }

    const payload = buildPayload();
    const send = (): void => createBooking.mutate(payload, {
      onSuccess: (response) => {
        hapticSuccess();
        // ── Stripe in-app capture extension point (DEFERRED) ─────────────────
        // When `response.client_secret` + `stripe_account_id` are returned (an
        // online deposit/full payment), the web presents a Stripe PaymentSheet
        // before confirming. We keep the payment-link model: the backend emails
        // `payment_url`. To enable in-app capture, present
        // `@stripe/stripe-react-native` PaymentSheet here, then fall through to
        // setConfirmation on payment success. Gated on Stripe Connect config
        // (publishable key + connected-account id) not provisioned in this env.
        setConfirmation({
          booking_id: response.booking_id,
          payment_url: response.payment_url,
          // The 201 says only `payment_url` (plus `card_hold_requested`) about
          // money, so a link IS the deposit request — the web's success card
          // reads it the same way (`hasDeposit = Boolean(result.payment_url)`).
          // Reading `requires_deposit` / `deposit_amount_pence` off the response
          // meant this notice never appeared: the route returns neither.
          requires_deposit:
            Boolean(response.payment_url) && !response.card_hold_requested && !response.card_on_file,
          card_hold_requested: response.card_hold_requested,
          card_hold_fee_pence: staffCardHold?.feePence ?? null,
          card_on_file: parseStaffCreateCardOnFile(response.card_on_file),
          guest_id: typeof response.guest_id === 'string' && response.guest_id ? response.guest_id : undefined,
          cancel_if_no_card: Boolean(cardFields?.cancel_if_no_card),
          deposit_outcome:
            response.payment_url && !response.card_hold_requested && !response.card_on_file
              ? (depositChoiceApplies && depositSent
                  ? staffDepositOutcomeFromServer(response, timeZone, chargeNoun)
                  : null) ?? depositOutcomeNow()
              : null,
          payment_link_sent: response.payment_link_sent,
          walk_in: source === 'walk-in',
          compliance_warnings: response.compliance_warnings,
          availability_override_warnings: response.availability_override_warnings,
          service_name: `${service.serviceName}${variant ? ` · ${variant.name}` : ''}`,
          guest_name: fullName,
          guest_contact: guest.email.trim() || guest.phone.trim() || undefined,
          date_label: formatSummaryDate(date),
          time_label: formatSummaryTime(slot.start_time),
          practitioner_name: practitionerName ?? '',
        });
      },
      onError: (error) =>
        handleCreateError(error, () =>
          resendOrReconcile(send, () =>
            void reconcileTimedOutCreate(slot.start_time.slice(0, 5), (bookingId) =>
              setConfirmation({
                booking_id: bookingId,
                service_name: `${service.serviceName}${variant ? ` · ${variant.name}` : ''}`,
                guest_name: fullName,
                date_label: formatSummaryDate(date),
                time_label: formatSummaryTime(slot.start_time),
                practitioner_name: practitionerName ?? '',
              }),
            ),
          ),
        ),
    });
    send();
  };

  return {
    createBooking,
    createMultiService,
    confirmation,
    complianceError,
    submitError,
    checkingCreate,
    confirm,
  };
}
