import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Share, StyleSheet, View } from 'react-native';

import { TapToPayEducationContent } from '@/components/payments/TapToPayEducation';
import { TapToPayProgress } from '@/components/payments/TapToPayProgress';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { CardAccountScope } from '@/components/bookings/CardAccountScope';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { OfflinePaymentNotice } from '@/components/payments/OfflinePaymentNotice';
import { ApiError } from '@/lib/api/client';
import { useIsOffline } from '@/lib/network/useIsOffline';
import { currencySymbol, formatPence, formatPositivePence, penceToPoundsInput } from '@/lib/format';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { newPaymentAttemptId } from '@/lib/payments/attempt-id';
import { useBluetoothReader } from '@/lib/payments/bluetoothReader';
import { READER_STARTING_UP_MESSAGE } from '@/lib/payments/reader-connect-errors';
import {
  cardOutcomeHeading,
  cardReceiptText,
  ChargeNotConfirmedError,
  isCardPaymentFailure,
  type CardReceipt,
  type CardSummary,
} from '@/lib/payments/card-outcome';
import { notifyCardPaymentNotApproved } from '@/lib/payments/card-outcome-notification';
import { loadLastMethod, rememberLastMethod } from '@/lib/payments/last-method';
import {
  checkChargeAmount,
  largeChargeQuestion,
  otherVisitLineNote,
  paymentMethodLabel,
  pendingCardPayments,
  pendingCardState,
  isRecordedPayment,
  refundablePaymentsFor,
  remainingAfterPayment,
  visitPaymentNote,
  type PendingCardVerdict,
} from '@/lib/payments/payment-display';
import { getStripePublishableKey } from '@/lib/env';
import { buildSupportsTapToPay } from '@/lib/payments/tap-to-pay-build-support';
import {
  TAP_TO_PAY_ON_IPHONE,
  TAP_TO_PAY_SYMBOL,
  tapToPayButtonLabel,
} from '@/lib/payments/tap-to-pay-copy';
import { isTerminalSdkAvailable } from '@/lib/payments/terminal-sdk';
import { useTapToPayReader } from '@/lib/payments/terminal';
import { usePendingCardClock } from '@/lib/payments/usePendingCardClock';
import {
  useCancelCardCollection,
  useRecordExternalPayment,
  useRefundPayment,
  useTakePayment,
  type InPersonReaderType,
} from '@/lib/queries/useTakePayment';
import {
  externalPaymentSignature,
  keyForExternalPayment,
  type ExternalPaymentKey,
} from '@/lib/payments/external-payment-key';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { BookingPaymentRow, VisitPayment } from '@/types/booking-detail';
import { CONFIRM_ARM_MS } from '@/lib/ui/confirm-arm';
import { useTapToPay } from '@/providers/TapToPayProvider';
import { useVenueContext } from '@/providers/VenueProvider';

/**
 * Take payment sheet (Tap to Pay design doc §7.8 + §7A.6).
 *
 * Opening this sheet is NON-COMMITTAL: staff can dismiss at any state with no
 * side effects. Nothing is charged until a card is confirmed or cash is
 * explicitly confirmed (§3.2).
 *
 * Every sub-step — reader pairing, the cash confirm, the in-flight-payment
 * warning — is folded in as a MODE of this sheet rather than a second stacked
 * Sheet: presenting a modal from inside a visible modal is unreliable on iOS
 * (see the app's stacked-modal note), which would strand staff mid-payment.
 */

export type TakePaymentTarget = {
  id: string;
  guestName: string;
  /**
   * Another business's booking (a linked partner or a collective member): the payment is recorded on
   * its books, and a card goes to its account, so the sheet says whose it is (2026-11-05).
   */
  ownerVenueName?: string | null;
  /** That business's id: a card for its booking is taken on ITS Stripe account, so the reader follows it. */
  ownerVenueId?: string | null;
  /**
   * Outstanding balance; null = price unknown, staff must enter an amount
   * (§5.7). VISIT-scoped: on a multi-service visit this is the whole visit's
   * balance, because one collection settles every service in it.
   */
  balanceDuePence: number | null;
  /** The visit behind that balance, so staff can see what it covers (§5.7). */
  visitPayment?: VisitPayment | null;
  /** Admin-only actions (refunds) follow the same rule as every money action. */
  isAdmin: boolean;
  /** Ledger rows from the booking GET; drives the refund list. */
  payments: BookingPaymentRow[];
  /** Venue has a connected Stripe account, so card options can work (§6.6). */
  cardPresentReady: boolean;
  /**
   * The venue's "Card payments in person" switch: a card refund goes through Stripe and follows it,
   * while a recorded cash or other payment can be removed with it off (2026-11-04). Absent reads as on.
   */
  cardRefundsAllowed?: boolean;
  /**
   * Step to open on. Defaults to the menu; `'refund'` lets the booking detail
   * link straight to the refund list instead of making staff find it behind
   * "Take payment"/"Paid". A card payment in flight still overrides this — that
   * warning exists to stop a double charge and must not be skippable.
   */
  initialMode?: 'menu' | 'refund';
};

type SheetMode =
  | 'menu'
  /** A card payment is still settling; warn before starting another. */
  | 'processing'
  | 'card'
  | 'pair'
  /** Confirm step for cash, so a mis-tap can't write a ledger row. */
  | 'cash'
  /** Note + confirm for a bank transfer, gift card and so on. */
  | 'external'
  | 'refund'
  | 'success';

/** How long an armed refund stays armed — the app's standard confirm window. */

/** What was just collected, for the success screen (§7.8). */
type SuccessInfo = {
  amountPence: number | null;
  /** Card payments email a receipt from the webhook; cash and refunds do not. */
  receiptEmailed: boolean;
  heading: string;
  /** Left to pay after a partial collection; null when it can't be worked out. */
  remainingPence: number | null;
  /** Card payments only: what "Share receipt" sends (Apple 5.10). */
  receipt?: CardReceipt;
  /** The line under the heading, where the usual "once the payment is confirmed" does not fit. */
  note?: string;
};

/** What a card collection reports back on success, for the receipt. */
type CardCollected = { paymentIntentId: string | null; card: CardSummary | null };

/** Open the share sheet with a card receipt. Never throws: sharing is optional. */
function shareCardReceipt(receipt: CardReceipt) {
  void Share.share({ message: cardReceiptText(receipt) }).catch(() => {
    // Dismissed, or no share targets. Nothing to recover.
  });
}

type TakePaymentSheetProps = {
  target: TakePaymentTarget | null;
  onClose: () => void;
};

export function TakePaymentSheet({ target, onClose }: TakePaymentSheetProps) {
  /**
   * Dismissing must leave NO side effects (§3.2). An in-flight card collection
   * is cancelled by `CardCollectSection`'s unmount cleanup, which covers every
   * route out of the sheet (Close, Back, or the host clearing the target).
   */
  const handleClose = onClose;

  const [mode, setMode] = useState<SheetMode>('menu');
  // Offline (AP-7): every way of taking money waits for the connection.
  const offline = useIsOffline();
  const [amountInput, setAmountInput] = useState('');
  /** The last value THIS component seeded, so a staff edit is distinguishable. */
  const [seededAmount, setSeededAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [seededId, setSeededId] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessInfo | null>(null);
  const [refundArmedId, setRefundArmedId] = useState<string | null>(null);
  const [readerType, setReaderType] = useState<InPersonReaderType>('tap_to_pay');
  /**
   * Set when the card step is entered from a just-completed pairing, so the
   * collection starts immediately. Without it staff would pair a reader and
   * then have to press "Use card reader" a second time, mid-payment, with the
   * client waiting.
   */
  const [autoCollect, setAutoCollect] = useState<InPersonReaderType | null>(null);
  const refundTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Same-frame guard for the cash/external write; see `recordCash`. */
  const recordingRef = useRef(false);
  /** The key for the cash/external payment being recorded; see `keyForExternalPayment`. */
  const externalKeyRef = useRef<ExternalPaymentKey | null>(null);

  const recordExternal = useRecordExternalPayment(target?.id ?? '');
  const refund = useRefundPayment(target?.id ?? '');
  const tapToPay = useTapToPay();
  const { name: venueName } = useVenueContext();

  /**
   * Clock for the pending-row age check, ticking only while there is a row whose
   * age could matter. Render must not read `Date.now()` itself — see
   * `usePendingCardClock`.
   */
  const nowMs = usePendingCardClock(pendingCardPayments(target?.payments).length > 0);

  // Reset every time a different booking opens the sheet, and follow the live
  // balance while it stays open.
  useEffect(() => {
    if (!target) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- seed local form state when the target changes
      setSeededId(null);
      return;
    }
    const seed =
      target.balanceDuePence != null ? penceToPoundsInput(target.balanceDuePence) : '';

    if (target.id !== seededId) {
      setSeededId(target.id);
      setSeededAmount(seed);
      setAmountInput(seed);
      setNote('');
      setError(null);
      setSuccess(null);
      setRefundArmedId(null);
      /**
       * A card payment already in flight opens on the warning rather than the
       * menu: starting a fresh collection over the top of one is exactly how a
       * client gets charged twice. A row that appears LATER (a confirm that
       * errored after Stripe captured, or a second device collecting) can't
       * move staff mid-flow, so it raises the persistent notice below instead.
       *
       * Only a FRESH, unexplained row gets to take the sheet over. A decline this
       * client watched, or a row so old its webhook is never coming, must not
       * stand between the venue and taking the money — it softens to the notice
       * below. `Date.now()` is fine here: an effect is not render.
       */
      setMode(
        pendingCardState({ payments: target.payments, nowMs: Date.now() }).verdict === 'in_flight'
          ? 'processing'
          : (target.initialMode ?? 'menu'),
      );
      return;
    }

    if (seed === seededAmount) return;
    // The live balance moved while the sheet was open (a deposit landed, or a
    // sibling service settled). Follow it ONLY while the field still holds what
    // we last put there: an amount the staff member typed is their decision,
    // not a stale default to be overwritten under their fingers.
    setSeededAmount(seed);
    if (amountInput === seededAmount) setAmountInput(seed);
  }, [target?.id, target?.balanceDuePence]); // eslint-disable-line react-hooks/exhaustive-deps

  // An armed refund must not outlive the sheet.
  useEffect(
    () => () => {
      if (refundTimer.current) clearTimeout(refundTimer.current);
    },
    [],
  );

  // Keep the Sheet mounted (hidden) so dismissal animates like the other sheets.
  if (!target) {
    return (
      <Sheet visible={false} onClose={handleClose}>
        <View />
      </Sheet>
    );
  }

  // Read once so the async handlers below close over a plain value rather than
  // re-narrowing `target` (which they cannot: it is a prop, not a const).
  const balancePence = target.balanceDuePence;
  const balanceKnown = balancePence != null;
  const visitNote = visitPaymentNote(target.visitPayment);
  /**
   * One verdict on the typed amount, shared by the card and the cash paths. It
   * blocks anything the charge route would silently clamp or reject, so staff
   * can never commit to a figure the ledger won't actually hold.
   */
  const amountCheck = checkChargeAmount(amountInput, balancePence);
  const amountValid = amountCheck.valid;
  const amountPence = amountCheck.amountPence ?? undefined;
  /** What will actually be taken: the typed amount, else the whole balance. */
  const chargePence = amountCheck.amountPence ?? balancePence;
  const chargeLabel = formatPence(chargePence) ?? 'the amount';
  const isPartial = balancePence != null && chargePence != null && chargePence < balancePence;

  /**
   * The card options must require EXACTLY what `TerminalProvider` requires to
   * mount, or they lead somewhere that cannot work. The publishable key is the
   * one condition that was missing: without it the provider renders its children
   * bare, so `useStripeTerminal` runs against the SDK's default context, its
   * `initialize` is undefined, and every collect ends on "Could not start the
   * card reader" — a build-configuration problem wearing a hardware error's
   * clothes. Cash and refunds are unaffected; only the card channel disappears.
   */
  const cardAvailable =
    target.cardPresentReady && isTerminalSdkAvailable() && Boolean(getStripePublishableKey());
  /**
   * iOS with Tap to Pay on iPhone available: its button goes straight into the
   * payment options, first in the list, rather than behind "Card payment"
   * (Apple 5.1, 5.2). Unknown device support reads as supported, as it does in
   * the card step. Android keeps the menu it ships with.
   */
  const tapToPayFirst =
    cardAvailable && Platform.OS === 'ios' && tapToPay.applies && tapToPay.supported !== false;
  const refundable = refundablePaymentsFor(target.payments, target.cardRefundsAllowed !== false, {
    otherBusiness: Boolean(target.ownerVenueName),
  });
  /** Only recorded payments to take back: they are removed, not refunded (no money moves through ResNeo). */
  const onlyRecorded = refundable.length > 0 && refundable.every((p) => isRecordedPayment(p));
  /**
   * Recomputed every render from the LIVE ledger the host feeds in, not just at
   * open: the backend writes the pending row when the PaymentIntent is created,
   * so one can appear while this sheet is on screen — a confirm that failed
   * after Stripe captured, or a colleague collecting on another device. Reading
   * it once at open would leave Retry (and cash) armed with no warning at all.
   *
   * `verdict` also decides how loud it is: see `pendingCardState`.
   */
  const pending = pendingCardState({ payments: target.payments, nowMs });
  const hasPendingCard = pending.verdict !== 'none';

  const busy = recordExternal.isPending || refund.isPending;
  /** The card steps replace the balance headline with what is being charged. */
  const isCharging = mode === 'card' || mode === 'pair';

  function fail(e: unknown, fallback: string) {
    hapticWarning();
    setError(e instanceof ApiError ? e.message : fallback);
  }

  function disarmRefund() {
    if (refundTimer.current) clearTimeout(refundTimer.current);
    refundTimer.current = null;
    setRefundArmedId(null);
  }

  function armRefund(paymentId: string) {
    hapticWarning();
    setRefundArmedId(paymentId);
    if (refundTimer.current) clearTimeout(refundTimer.current);
    // Disarm on its own so a walked-away-from sheet can't be finished off by
    // whoever picks the phone up next.
    refundTimer.current = setTimeout(() => setRefundArmedId(null), CONFIRM_ARM_MS);
  }

  async function recordCash(method: 'cash' | 'external') {
    /**
     * Same-frame re-entry guard as the card path, and the more important of the
     * two. `busy` is derived from mutation state that has not re-rendered yet,
     * so two taps in one frame both pass it. A server with POS Pass 0 also
     * dedupes on the `client_request_id` sent below, but an older one inserts a
     * ledger row unconditionally, so a double tap there records the money twice
     * and only an admin can reverse it.
     */
    if (recordingRef.current) return;
    recordingRef.current = true;
    setError(null);
    // Kept across a failed or timed-out attempt, so recording the same payment again sends the
    // same key and a server with POS Pass 0 records it once. Cleared on success.
    const held = keyForExternalPayment(
      externalKeyRef.current,
      externalPaymentSignature({ bookingId: target?.id ?? '', method, amountPence }),
    );
    externalKeyRef.current = held;
    try {
      const result = await recordExternal.mutateAsync({
        method,
        ...(amountPence != null ? { amountPence } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        clientRequestId: held.key,
      });
      externalKeyRef.current = null;
      hapticSuccess();
      // Cash and other settlements are recorded straight to the ledger, with no
      // Stripe leg and therefore no emailed receipt.
      //
      // Read back what the SERVER recorded rather than what this screen believed
      // the balance was: blank means "take the full balance", and that balance is
      // stale the moment a colleague settles a sibling service on another device.
      // The route echoes both figures for this reason. Local values remain the
      // fallback for a backend that predates the echo.
      const collected = result?.amount_pence ?? amountPence ?? balancePence;
      const remaining =
        result?.balance_due_pence ?? remainingAfterPayment(balancePence, collected);
      setSuccess({
        amountPence: collected,
        receiptEmailed: false,
        heading: 'Payment recorded',
        remainingPence: remaining,
      });
      setMode('success');
    } catch (e) {
      // A TIMEOUT here is ambiguous, not a failure. apiFetch aborts at 15s, so
      // the row may well have landed. The key above makes a retry safe on a server
      // with POS Pass 0, but not on an older one, which ignores it. Saying "could not be recorded" invites staff to record the same
      // cash again, putting double the money in the ledger against one payment.
      // The hook now refetches on error too, so the history below is authoritative.
      if (e instanceof ApiError && e.status === 408) {
        hapticWarning();
        setError(
          'We could not confirm whether this payment was recorded. Check the payment history below before recording it again.',
        );
      } else {
        fail(e, 'The payment could not be recorded.');
      }
    } finally {
      recordingRef.current = false;
    }
  }

  async function runRefund(paymentId: string, paymentBookingId?: string, recorded = false) {
    setError(null);
    try {
      // Route to the booking the row is anchored to, not the one on screen —
      // a visit payment is listed on every line but only refundable from its
      // own (§5.7).
      await refund.mutateAsync({ paymentId, paymentBookingId });
      hapticSuccess();
      disarmRefund();
      setSuccess({
        amountPence: null,
        receiptEmailed: false,
        heading: recorded ? 'Payment removed' : 'Refund issued',
        remainingPence: null,
        // A removal is bookkeeping and takes effect at once; a card refund waits on Stripe.
        note: recorded
          ? 'It is off the booking now, so the booking shows that amount as still to pay.'
          : 'The booking updates in a moment once the refund is confirmed.',
      });
      setMode('success');
    } catch (e) {
      fail(e, 'The refund could not be completed.');
    }
  }

  return (
    <Sheet visible onClose={handleClose}>
      <View style={styles.body}>
        {/* The balance shown here is a snapshot taken when the sheet opened, so
            it is hidden once something has been collected rather than showing a
            stale "due" figure. On the card steps it is replaced by the amount
            about to be taken, which is the one number that must be unambiguous
            while a client is holding their card out. */}
        {mode !== 'success' ? (
          <View style={styles.header}>
            <Text variant="overline" tone="muted">
              Take payment
            </Text>
            <Text variant="title">
              {isCharging
                ? `Charging ${chargeLabel}`
                : balanceKnown
                  ? `${formatPositivePence(balancePence) ?? 'Nothing'} due`
                  : 'Enter the amount'}
            </Text>
            <Text variant="bodySmall" tone="muted">
              {target.guestName}
            </Text>
            {target.ownerVenueName ? (
              <Text variant="bodySmall" tone="muted" testID="take-payment-owner">
                {`This is ${target.ownerVenueName}'s booking, so the payment is recorded for them.`}
              </Text>
            ) : null}
            {isCharging && isPartial ? (
              <Text variant="bodySmall" tone="muted">
                Part of the {formatPence(balancePence)} outstanding.
              </Text>
            ) : null}
            {/* §5.7: on a multi-service visit the balance above covers every
                service, not just the one that was opened. Without this line a
                £30 service showing "£90.00 due" looks like a bug. */}
            {visitNote ? (
              <Text variant="bodySmall" tone="muted">
                {visitNote}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* ── Success (§7.8) ──────────────────────────────────────────── */}
        {mode === 'success' && success ? (
          <>
            <View style={styles.successBlock}>
              <Text variant="title" tone="success">
                {success.amountPence != null
                  ? `${formatPence(success.amountPence)} collected`
                  : success.heading}
              </Text>
              {/* A part payment leaves money on the appointment, and staff are
                  about to tell the client they are done. Say what is left. */}
              {success.remainingPence != null && success.remainingPence > 0 ? (
                <Text variant="bodyMedium">
                  {formatPence(success.remainingPence)} is still outstanding.
                </Text>
              ) : null}
              {success.receiptEmailed ? (
                <Text variant="bodySmall" tone="muted">
                  A receipt has been emailed to {target.guestName}.
                </Text>
              ) : null}
              <Text variant="caption" tone="muted">
                {success.note ?? 'The booking updates in a moment once the payment is confirmed.'}
              </Text>
            </View>
            <View style={styles.buttons}>
              <Button label="Done" onPress={handleClose} fullWidth />
              {success.receipt ? (
                <Button
                  label="Share receipt"
                  variant="secondary"
                  onPress={() => shareCardReceipt(success.receipt!)}
                  fullWidth
                />
              ) : null}
            </View>
          </>
        ) : null}

        {/* ── A card payment is still settling ────────────────────────── */}
        {/* As a whole step when the sheet opened on one... */}
        {mode === 'processing' ? (
          <>
            <PendingCardNotice
              verdict={pending.verdict}
              totalPence={pending.totalPence}
              guestName={target.guestName}
            />
            <View style={styles.buttons}>
              <Button label="Wait and close" onPress={handleClose} fullWidth />
              <Button
                label="Take another payment anyway"
                variant="secondary"
                onPress={() => {
                  setError(null);
                  setMode('menu');
                }}
                fullWidth
              />
            </View>
          </>
        ) : hasPendingCard && mode !== 'success' ? (
          /* ...and as a notice pinned above whatever step staff are already on
             when one shows up mid-flow. It sits above every button that could
             commit money — Retry included — rather than only the card ones. A
             stale row lands here too, informational rather than blocking. */
          <PendingCardNotice
            verdict={pending.verdict}
            totalPence={pending.totalPence}
            guestName={target.guestName}
          />
        ) : null}

        {/* Offline (AP-7): say so, and hold every way of taking money until the phone reconnects. */}
        {mode === 'menu' || mode === 'cash' || mode === 'external' || mode === 'card' ? <OfflinePaymentNotice /> : null}

        {/* ── Method menu ─────────────────────────────────────────────── */}
        {mode === 'menu' ? (
          <>
            <Input
              label={balanceKnown ? `Amount (${currencySymbol()})` : `Amount to charge (${currencySymbol()})`}
              helper={
                balanceKnown
                  ? 'Leave as is to take the full balance, or change it to take part of it.'
                  : 'This appointment has no set price, so enter what the client is paying.'
              }
              value={amountInput}
              onChangeText={setAmountInput}
              keyboardType="decimal-pad"
              inputMode="decimal"
              editable={!busy}
              error={amountCheck.error ?? undefined}
            />

            <View style={styles.buttons}>
              {tapToPayFirst ? (
                <>
                  <Button
                    label={TAP_TO_PAY_ON_IPHONE}
                    leftIcon={<TapToPayIcon />}
                    disabled={!amountValid || busy || offline}
                    onPress={() => {
                      setError(null);
                      setSuccess(null);
                      setReaderType('tap_to_pay');
                      setAutoCollect('tap_to_pay');
                      setMode('card');
                    }}
                    fullWidth
                  />
                  <Button
                    label="Card reader"
                    variant="secondary"
                    disabled={!amountValid || busy || offline}
                    onPress={() => {
                      setError(null);
                      setSuccess(null);
                      setReaderType('bluetooth');
                      setAutoCollect('bluetooth');
                      setMode('card');
                    }}
                    fullWidth
                  />
                </>
              ) : cardAvailable ? (
                <Button
                  label="Card payment"
                  disabled={!amountValid || busy || offline}
                  onPress={() => {
                    setError(null);
                    setSuccess(null);
                    setMode('card');
                  }}
                  fullWidth
                />
              ) : null}
              <Button
                label="Record cash"
                variant="secondary"
                disabled={!amountValid || busy || offline}
                onPress={() => {
                  setError(null);
                  setMode('cash');
                }}
                fullWidth
              />
              <Button
                label="Record other payment"
                variant="secondary"
                disabled={!amountValid || busy || offline}
                onPress={() => {
                  setError(null);
                  setMode('external');
                }}
                fullWidth
              />
              {target.isAdmin && refundable.length > 0 ? (
                <Button
                  label={onlyRecorded ? 'Remove a payment' : 'Refund a payment'}
                  variant="ghost"
                  disabled={busy}
                  onPress={() => {
                    setError(null);
                    setMode('refund');
                  }}
                  fullWidth
                />
              ) : null}
            </View>
          </>
        ) : null}

        {/* ── Card capture (SDK-gated) ────────────────────────────────── */}
        {(mode === 'card' || mode === 'pair') && cardAvailable ? (
          <CardAccountScope ownerVenueId={target.ownerVenueId ?? null}>
        {mode === 'card' ? (
          <CardCollectSection
            bookingId={target.id}
            amountPence={amountPence}
            readerType={readerType}
            onReaderTypeChange={setReaderType}
            autoCollect={autoCollect}
            onAutoCollectHandled={() => setAutoCollect(null)}
            isAdmin={target.isAdmin}
            guestName={target.guestName}
            venueName={venueName}
            onPair={() => setMode('pair')}
            onDone={(collected, details) => {
              // Card payments settle through Stripe, and the webhook emails the
              // receipt on success (§6.5) — so this is the only path that can
              // promise one. The share sheet is the second route to it, which
              // Apple asks for whatever the outcome (5.10).
              setSuccess({
                amountPence: collected,
                receiptEmailed: true,
                heading: 'Payment collected',
                remainingPence: remainingAfterPayment(balancePence, collected),
                receipt: {
                  venueName,
                  amountPence: collected,
                  outcome: null,
                  at: new Date(),
                  paymentIntentId: details?.paymentIntentId ?? null,
                  card: details?.card ?? null,
                },
              });
              setMode('success');
            }}
            onBack={() => setMode('menu')}
          />
        ) : null}

        {/* ── Bluetooth reader pairing (folded in, not a stacked sheet) ─ */}
        {mode === 'pair' ? (
          <ReaderPairingSection
            onPaired={() => {
              setReaderType('bluetooth');
              setAutoCollect('bluetooth');
              setMode('card');
            }}
            onBack={() => setMode('card')}
          />
        ) : null}
          </CardAccountScope>
        ) : null}

        {/* ── Record cash (confirm step) ──────────────────────────────── */}
        {mode === 'cash' ? (
          <>
            <Text variant="bodyMedium">Record {chargeLabel} taken in cash?</Text>
            <Text variant="bodySmall" tone="muted">
              This writes a payment straight onto the booking. Only an admin can reverse it.
            </Text>
            <View style={styles.buttons}>
              <Button
                label={`Record ${chargeLabel} cash`}
                disabled={!amountValid || busy || offline}
                loading={recordExternal.isPending}
                onPress={() => void recordCash('cash')}
                fullWidth
              />
              <Button
                label="Back"
                variant="secondary"
                disabled={busy}
                onPress={() => setMode('menu')}
                fullWidth
              />
            </View>
          </>
        ) : null}

        {/* ── Record other payment (note) ─────────────────────────────── */}
        {mode === 'external' ? (
          <>
            <Input
              label="Note (optional)"
              placeholder="e.g. own card machine, bank transfer"
              value={note}
              onChangeText={setNote}
              editable={!busy}
            />
            <View style={styles.buttons}>
              <Button
                label={`Record ${chargeLabel}`}
                disabled={!amountValid || busy || offline}
                loading={recordExternal.isPending}
                onPress={() => void recordCash('external')}
                fullWidth
              />
              <Button
                label="Back"
                variant="secondary"
                disabled={busy}
                onPress={() => setMode('menu')}
                fullWidth
              />
            </View>
          </>
        ) : null}

        {/* ── Refund (admin) ──────────────────────────────────────────── */}
        {mode === 'refund' ? (
          <>
            <Text variant="bodySmall" tone="muted">
              {onlyRecorded
                ? 'Removing a payment takes it off the booking, so it shows as still to pay. Use it to correct a mistake, or when you have given the money back.'
                : "Refunds are for the full payment. Card refunds go back to the client's card. Removing a cash or other payment takes it off the booking."}
            </Text>
            <View style={styles.buttons}>
              {refundable.map((p) => {
                const lineNote = otherVisitLineNote(p, target.id);
                const armed = refundArmedId === p.id;
                return (
                  <View key={p.id} style={styles.refundRow}>
                    <Button
                      // The amount stays in the label while armed: it is the one
                      // fact worth re-reading at the moment of confirming.
                      label={
                        isRecordedPayment(p)
                          ? armed
                            ? `Tap again to remove ${formatPence(p.amount_pence)}`
                            : `Remove ${formatPence(p.amount_pence)} · ${paymentMethodLabel(p.method)}`
                          : armed
                            ? `Tap again to refund ${formatPence(p.amount_pence)}`
                            : `Refund ${formatPence(p.amount_pence)} · ${paymentMethodLabel(p.method)}`
                      }
                      variant="danger"
                      disabled={busy}
                      loading={refund.isPending && armed}
                      onPress={() => {
                        if (!armed) {
                          armRefund(p.id);
                          return;
                        }
                        void runRefund(p.id, p.booking_id, isRecordedPayment(p));
                      }}
                      fullWidth
                    />
                    {armed ? (
                      <Button
                        label={isRecordedPayment(p) ? 'Keep payment' : 'Cancel refund'}
                        variant="ghost"
                        disabled={busy}
                        onPress={disarmRefund}
                        fullWidth
                      />
                    ) : null}
                    {lineNote ? (
                      <Text variant="bodySmall" tone="muted">
                        {lineNote}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
              <Button
                label="Back"
                variant="secondary"
                disabled={busy}
                onPress={() => {
                  disarmRefund();
                  setMode('menu');
                }}
                fullWidth
              />
            </View>
          </>
        ) : null}

        {error ? (
          <Text variant="bodySmall" tone="danger">
            {error}
          </Text>
        ) : null}

        {mode === 'menu' ? (
          <Button label="Close" variant="secondary" onPress={handleClose} fullWidth />
        ) : null}
      </View>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// "A card payment is still going through"
// ---------------------------------------------------------------------------

/**
 * The one warning that stops a client being charged twice, so it reads
 * identically whether it is the whole step (sheet opened on a pending row) or a
 * notice pinned over another step (row appeared while staff were mid-flow).
 *
 * Two registers, because "wait a moment" and "this one is not coming back" need
 * completely different things from staff:
 *  - `in_flight`: wait, and don't collect again.
 *  - `stale`: stop waiting. Nothing in the app can settle or cancel a stuck
 *    `pending` row (see Docs/TAP_TO_PAY.md, "Backend requirements"), so the copy
 *    has to hand staff the two places that CAN answer whether the money arrived —
 *    the booking's payment history and the Stripe dashboard — and make clear
 *    they are not blocked from taking payment in the meantime.
 */
function PendingCardNotice({
  verdict,
  totalPence,
  guestName,
}: {
  verdict: PendingCardVerdict;
  totalPence: number;
  guestName: string;
}) {
  const { colors } = useTheme();
  const amount = totalPence > 0 ? ` of ${formatPence(totalPence)}` : '';

  if (verdict === 'stale') {
    return (
      <View style={styles.notice}>
        <Text variant="bodyMedium" color={colors.warning}>
          A card payment{amount} started a while ago and still has not been confirmed.
        </Text>
        <Text variant="bodySmall" tone="muted">
          It may or may not have gone through. Check the payment history on this booking, or the
          payment in your Stripe dashboard, before taking another card payment. Cash and other
          payments are not affected.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.notice}>
      <Text variant="bodyMedium" color={colors.warning}>
        A card payment{amount} is still going through. It normally finishes within a few seconds.
      </Text>
      <Text variant="bodySmall" tone="muted">
        Taking another payment now could charge {guestName} twice. If it is still here in a few
        minutes, check the payment in your Stripe dashboard before collecting again.
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Card capture — only mounted when the Terminal SDK is available (§7.6/§7.7)
// ---------------------------------------------------------------------------

/**
 * `processing` is the gap between the card being read and Stripe confirming the
 * payment, shown as its own step (Apple 5.8) rather than leaving "hold the card"
 * on screen after the card has gone.
 */
type CardStage = 'idle' | 'preparing' | 'collecting' | 'confirming' | 'processing' | 'success' | 'error';

/** Apple's Tap to Pay symbol on the button (5.5). iOS only; SF Symbols. */
function TapToPayIcon() {
  const { colors } = useTheme();
  if (Platform.OS !== 'ios') return null;
  return <SymbolView name={TAP_TO_PAY_SYMBOL.ios} size={20} tintColor={colors.onColor} />;
}

function CardCollectSection({
  bookingId,
  amountPence,
  readerType,
  onReaderTypeChange,
  autoCollect,
  onAutoCollectHandled,
  isAdmin,
  guestName,
  venueName,
  onPair,
  onDone,
  onBack,
}: {
  bookingId: string;
  amountPence: number | undefined;
  readerType: InPersonReaderType;
  onReaderTypeChange: (t: InPersonReaderType) => void;
  /** Start collecting on this channel as soon as the section mounts. */
  autoCollect: InPersonReaderType | null;
  onAutoCollectHandled: () => void;
  /** Only an admin may accept Apple's Tap to Pay on iPhone terms (Apple 3.8). */
  isAdmin: boolean;
  guestName: string;
  venueName: string | null;
  onPair: () => void;
  onDone: (collectedPence: number | null, details?: CardCollected) => void;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  const tapToPay = useTapToPayReader();
  const tapToPayStatus = useTapToPay();
  const bluetooth = useBluetoothReader();
  const takePayment = useTakePayment(bookingId);
  const cancelCollection = useCancelCardCollection();

  const [stage, setStage] = useState<CardStage>('idle');
  const [message, setMessage] = useState<string | null>(null);
  /** How the last card attempt ended, for its heading and receipt (Apple 5.9, 5.10). */
  const [failed, setFailed] = useState<CardReceipt | null>(null);
  /**
   * Apple's terms were just accepted at checkout. The education runs, then staff
   * tap the button again — the client is waiting, so no second terms or
   * education step can appear once they start.
   */
  const [justTurnedOn, setJustTurnedOn] = useState(false);
  /** The app's own education, when Apple's cannot be shown (iOS 16.4–17). */
  const [showEducation, setShowEducation] = useState(false);
  /** The channel of the last failed attempt, so Retry repeats the same one. */
  const [lastTried, setLastTried] = useState<InPersonReaderType | null>(null);
  /**
   * Web PAY-A-F19 (owner, 2026-11-08): the whole balance above the 1,000 cap is asked about once
   * the card is read, before it is charged ("Charge £1,240.00 to the card ending 4242?").
   */
  const [largeCharge, setLargeCharge] = useState<{ amountPence: number; card: CardSummary | null } | null>(null);
  /** Answers the question above; held in a ref so leaving the sheet can answer "no". */
  const largeChargeAnswer = useRef<((go: boolean) => void) | null>(null);
  /** A neutral line after staff said "Not now": nothing was charged. */
  const [notice, setNotice] = useState<string | null>(null);
  /** Ref (not state) so the unmount cleanup below reads the CURRENT value. */
  const collectingRef = useRef(false);
  /**
   * Same-frame re-entry guard. `busy` is derived from state, so two taps landing
   * in one frame both see `busy === false` and both fire: two attempt ids, two
   * PaymentIntents, and an orphan pending row left behind when the second one
   * loses the race with "the SDK is busy".
   */
  const startingRef = useRef(false);
  /**
   * Which attempt is current. Cancel bumps it, and an attempt whose generation is
   * stale must neither touch state nor — the part that matters — go on to create
   * a PaymentIntent for a payment staff have already walked away from.
   */
  const attemptRef = useRef(0);

  // Dismissing mid-collection must leave nothing waiting on a card tap (§3.2).
  // Unmount is the reliable hook for that: this section is torn down whether
  // staff press Close, press Back, or the sheet itself closes.
  useEffect(
    () => () => {
      // A large charge still waiting for its answer is not taken: the hook cancels it.
      largeChargeAnswer.current?.(false);
      largeChargeAnswer.current = null;
      if (collectingRef.current) void cancelCollection();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup must run only on unmount
    [],
  );

  // Device capability drives which options exist (§7A.3), and the remembered
  // method means staff are not re-asked on every appointment (§7A.6).
  useEffect(() => {
    // Only ask the SDK about the phone's own reader on a build that is allowed
    // to use it — on iOS without the entitlement the question is meaningless and
    // the native call is a needless place to throw.
    if (buildSupportsTapToPay()) void tapToPay.checkSupport();
    // Not when arriving to collect on a channel already chosen (the Tap to Pay /
    // Card reader buttons, or a fresh pairing): the remembered method resolves a
    // moment later and would relabel the attempt in progress.
    if (autoCollect) return;
    void loadLastMethod().then((remembered) => {
      if (remembered) onReaderTypeChange(remembered);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Two independent gates, and the build one has to come first: `checkSupport`
   * deliberately leaves support UNKNOWN when the SDK errors (a false negative
   * would hide Tap to Pay on a capable phone), and unknown reads as supported.
   * On a build with no entitlement that would offer a button which fails mid
   * payment, with a client waiting.
   */
  const supportsTapToPay = buildSupportsTapToPay() && tapToPay.supported !== false;
  const readerConnected = bluetooth.connected != null;

  // Continue straight into collection after a fresh pairing (fires once).
  useEffect(() => {
    if (!autoCollect) return;
    onAutoCollectHandled();
    void collect(autoCollect);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot on arrival
  }, [autoCollect]);

  /**
   * Abandon the prepare in flight and come back to a state staff can act from.
   *
   * The bug this exists for: a prepare that never settled left `busy` true, and
   * `busy` disabled every button INCLUDING Back — so a scan that found nothing
   * trapped the staff member on "Getting the card reader ready" until the whole
   * sheet was closed. Cancelling has to reach the SDK too, because an abandoned
   * discovery is refused-as-busy on the next attempt.
   */
  function cancelPrepare() {
    attemptRef.current += 1;
    // Released here, not in the abandoned attempt's `finally`: the collect
    // buttons and Retry must be live again immediately. `collectingRef` is
    // deliberately left alone — nothing is collecting yet at this stage, and it
    // is the unmount cleanup's only signal that one needs cancelling.
    startingRef.current = false;
    void tapToPay.abort();
    void bluetooth.abort();
    setStage('idle');
    setMessage(null);
  }

  /**
   * Abandon a collection the client never completed — they changed their mind,
   * or walked off. `collectPaymentMethod` waits indefinitely for a card, so
   * without this nothing ends the state on its own.
   *
   * Reaching the SDK matters as much as the UI: an abandoned collection is
   * refused-as-busy on the next attempt. Clearing `collectingRef` stops the
   * unmount cleanup cancelling a second time if staff then close the sheet.
   *
   * The pending ledger row created before the card was read is cleared by the
   * attempt's own `reportFailure`, which matches the SDK's `CANCELED` code and
   * then asks the server to cancel the PaymentIntent. Matching on the code is
   * the whole trick: an error the SDK raises itself carries no PaymentIntent, so
   * a cancellation used to read as ambiguous and kept warning staff.
   */
  function cancelCollect() {
    attemptRef.current += 1;
    startingRef.current = false;
    collectingRef.current = false;
    void cancelCollection();
    setStage('idle');
    setMessage(null);
  }

  function answerLargeCharge(go: boolean) {
    const answer = largeChargeAnswer.current;
    largeChargeAnswer.current = null;
    setLargeCharge(null);
    answer?.(go);
  }

  async function collect(kind: InPersonReaderType) {
    if (startingRef.current) return;
    startingRef.current = true;
    const attempt = ++attemptRef.current;
    /** True once Cancel (or a newer attempt) has superseded this one. */
    const superseded = () => attemptRef.current !== attempt;
    try {
      setMessage(null);
      setNotice(null);
      setFailed(null);
      setJustTurnedOn(false);
      setShowEducation(false);
      setStage('preparing');
      setLastTried(kind);
      onReaderTypeChange(kind);

      // Ensure a reader is ready for the chosen channel.
      /**
       * Each `await` below is followed by a `superseded()` check, and they are the
       * only awaits between "staff pressed collect" and the charge route — so a
       * cancelled attempt can neither write state nor create a PaymentIntent that
       * nobody is watching.
       */
      if (kind === 'tap_to_pay') {
        // The reason comes back from the call, not from hook state: reading
        // `tapToPay.error` here would see the pre-await render's value.
        //
        // iOS: only an admin may accept Apple's terms if they have not been yet
        // (3.8). Anyone else gets `terms_not_accepted`, whose message tells them
        // to ask an admin (3.8.1). If this is the first use and an admin is
        // here, pressing the button is what brings Apple's terms up (3.7, 5.3).
        const result = await tapToPay.connect(
          Platform.OS === 'ios' ? { tosAcceptancePermitted: isAdmin } : undefined,
        );
        if (superseded()) return;
        tapToPayStatus.recordConnect(result);
        if (!result.ok) {
          setStage('error');
          setMessage(result.error ?? 'The card reader could not be started.');
          return;
        }
        if (result.acceptedTerms) {
          // Apple's education straight after the terms (4.2), then back to the
          // button: taking the payment is one more tap, with nothing left to
          // interrupt it.
          const shown = await tapToPayStatus.showEducation();
          if (superseded()) return;
          if (!shown) setShowEducation(true);
          setJustTurnedOn(true);
          setStage('idle');
          return;
        }
      } else if (!readerConnected) {
        // Try the reader this device already knows before making staff pick one
        // from a list (§7A.5): the common case is the same reader every day.
        const reconnected = await bluetooth.reconnectRemembered();
        if (superseded()) return;
        if (!reconnected) {
          onPair();
          setStage('idle');
          return;
        }
      }

      setStage('collecting');
      collectingRef.current = true;
      try {
        // ONE attempt id per user-initiated attempt (§6.3c): a double-fired
        // mutation reuses it and stays idempotent; a later retry mints a new one.
        const attemptId = newPaymentAttemptId();
        const res = await takePayment.mutateAsync({
          attemptId,
          ...(amountPence != null ? { amountPence } : {}),
          readerType: kind,
          // The card is read; now Stripe confirms. "Hold the card" would be
          // wrong from here on (5.8).
          onCardRead: () => {
            if (!superseded()) setStage('processing');
          },
          // The whole balance above the cap: ask before it is charged (PAY-A-F19).
          confirmLargeCharge: (info) =>
            new Promise<boolean>((resolve) => {
              if (superseded()) {
                resolve(false);
                return;
              }
              largeChargeAnswer.current = resolve;
              setLargeCharge(info);
              setStage('confirming');
            }),
        });
        // Reported even when this attempt was superseded. Cancel races the card:
        // if the money moved, staff must be told, whatever they pressed a moment
        // earlier. Silence here would hide a real payment.
        collectingRef.current = false;
        hapticSuccess();
        setStage('success');
        rememberLastMethod(kind);
        onDone(res.amountPence ?? null, {
          paymentIntentId: res.paymentIntentId ?? null,
          card: res.card ?? null,
        });
      } catch (e) {
        // The other side of that race, and the opposite rule: cancelling makes
        // `collectPaymentMethod` throw, so without this the staff member who
        // just pressed Cancel is shown "The card was not read." as if something
        // went wrong. A superseded failure is the cancel completing, not an error.
        if (superseded()) return;
        collectingRef.current = false;
        if (e instanceof ChargeNotConfirmedError) {
          // Staff said "Not now": the card was read but nothing was taken. Back to the
          // collect buttons, with no error.
          setStage('idle');
          setNotice('Nothing was charged.');
          return;
        }
        hapticWarning();
        setStage('error');
        setMessage(
          e instanceof ApiError
            ? e.message
            : e instanceof Error
              ? e.message
              : 'The payment was not completed.',
        );
        if (isCardPaymentFailure(e)) {
          setFailed({
            venueName,
            amountPence: e.amountPence,
            outcome: e.outcome,
            at: new Date(),
            paymentIntentId: e.paymentIntentId,
            card: e.card,
          });
          // If staff have already left the app, the screen cannot tell them (5.12).
          void notifyCardPaymentNotApproved({
            outcome: e.outcome,
            amountPence: e.amountPence,
            guestName,
          });
        }
      }
    } finally {
      // Released on every route out, including the connect-failed and
      // sent-to-pairing early returns, so Retry is never dead. A superseded
      // attempt leaves it alone: Cancel already released it, and a newer attempt
      // may be holding it.
      if (!superseded()) startingRef.current = false;
    }
  }

  // Reader work counts as busy too: a firmware install or an in-progress
  // connect must not leave the collect buttons tappable.
  const busy =
    stage === 'preparing' ||
    stage === 'collecting' ||
    stage === 'confirming' ||
    stage === 'processing' ||
    bluetooth.status === 'connecting' ||
    bluetooth.status === 'updating';
  /**
   * While an attempt is in flight the bottom button cancels it instead of
   * navigating — "Back" would read as if it also abandoned the payment sheet.
   *
   * `collecting` is included because a client who changes their mind at the
   * reader is the ordinary case, not an edge one, and nothing else ends that
   * state: `collectPaymentMethod` waits for a card indefinitely.
   */
  const canCancelAttempt = stage === 'preparing' || stage === 'collecting';

  // The question about a large charge replaces every other control until it is answered.
  if (stage === 'confirming' && largeCharge) {
    const amountLabel = formatPence(largeCharge.amountPence) ?? 'the amount';
    return (
      <View style={styles.notice} testID="large-charge-confirm">
        <Text variant="bodyMedium">{largeChargeQuestion(largeCharge.amountPence, largeCharge.card?.last4)}</Text>
        <Text variant="bodySmall" tone="muted">
          {`This is the whole balance for ${guestName}. Nothing is taken until you choose.`}
        </Text>
        <View style={styles.buttons}>
          <Button label={`Charge ${amountLabel}`} onPress={() => answerLargeCharge(true)} fullWidth />
          <Button label="Not now" variant="secondary" onPress={() => answerLargeCharge(false)} fullWidth />
        </View>
      </View>
    );
  }

  return (
    <>
      {bluetooth.status === 'updating' ? (
        <Text variant="bodySmall" tone="muted">
          Updating your reader. Keep it nearby and switched on. This can take a few minutes.
          {bluetooth.updateProgress != null
            ? ` ${Math.round(bluetooth.updateProgress * 100)}%`
            : ''}
        </Text>
      ) : null}

      {bluetooth.batteryLow ? (
        <Text variant="caption" color={colors.warning}>
          Reader battery low. Charge it soon.
        </Text>
      ) : null}

      {bluetooth.reconnecting ? (
        <Text variant="bodySmall" tone="muted">
          The reader lost its connection. Reconnecting. Keep it switched on and close by.
        </Text>
      ) : null}

      {stage === 'collecting' ? (
        <Text variant="bodyMedium">
          {readerType === 'tap_to_pay'
            ? "Hold the client's card near the top of your phone."
            : 'Hold the card to the reader, or insert the chip.'}
        </Text>
      ) : null}

      {stage === 'processing' ? (
        <View style={styles.inlineRow}>
          <ActivityIndicator size="small" color={colors.brand} />
          <Text variant="bodyMedium">Processing payment…</Text>
        </View>
      ) : null}

      {/* Tap to Pay on iPhone shows Apple's configuration progress while it gets
          ready (5.7, 3.9.1); a card reader keeps its plain line. */}
      {stage === 'preparing' ? (
        Platform.OS === 'ios' && readerType === 'tap_to_pay' ? (
          <TapToPayProgress progress={tapToPay.progress} />
        ) : (
          <Text variant="bodySmall" tone="muted">
            {readerType === 'bluetooth' && bluetooth.retrying
              ? READER_STARTING_UP_MESSAGE
              : 'Getting the card reader ready.'}
          </Text>
        )
      ) : null}

      {justTurnedOn ? (
        <Text variant="bodyMedium" color={colors.success}>
          {`${TAP_TO_PAY_ON_IPHONE} is on. Tap it to take the payment.`}
        </Text>
      ) : null}

      {showEducation ? <TapToPayEducationContent /> : null}

      {stage === 'error' && failed?.outcome ? (
        <Text variant="bodyMedium" tone="danger">
          {cardOutcomeHeading(failed.outcome)}
        </Text>
      ) : null}

      {message ? (
        <Text variant="bodySmall" tone="danger">
          {message}
        </Text>
      ) : null}

      {notice ? (
        <Text variant="bodySmall" tone="muted">
          {notice}
        </Text>
      ) : null}

      <View style={styles.buttons}>
        {supportsTapToPay ? (
          <Button
            label={tapToPayButtonLabel()}
            leftIcon={<TapToPayIcon />}
            disabled={busy}
            loading={busy && readerType === 'tap_to_pay'}
            onPress={() => void collect('tap_to_pay')}
            fullWidth
          />
        ) : null}
        {__DEV__ && !supportsTapToPay ? (
          <Text variant="caption" tone="muted">
            {buildSupportsTapToPay()
              ? 'Tap to Pay hidden: this build failed Stripe’s real-device check. Real Tap to Pay never runs on debuggable dev builds or with Developer options on. Test it with the preview build, or set EXPO_PUBLIC_TERMINAL_SIMULATED=true here.'
              : 'Tap to Pay hidden: this iOS build carries no Apple proximity-reader entitlement, or this device is an iPad or an iPhone older than the XS. The card reader path is Bluetooth only. See lib/payments/tap-to-pay-build-support.ts.'}
          </Text>
        ) : null}
        <Button
          label={readerConnected ? 'Use card reader' : 'Connect a card reader'}
          variant="secondary"
          disabled={busy}
          loading={busy && readerType === 'bluetooth'}
          onPress={() => void collect('bluetooth')}
          fullWidth
        />
        {stage === 'error' && lastTried ? (
          <>
            <Button
              label="Retry"
              variant="secondary"
              disabled={busy}
              onPress={() => void collect(lastTried)}
              fullWidth
            />
            {/* A declined card is still a transaction the client may want a
                record of (5.10). The webhook only emails approved ones. */}
            {failed?.outcome === 'declined' ? (
              <Button
                label="Share receipt"
                variant="secondary"
                onPress={() => shareCardReceipt(failed)}
                fullWidth
              />
            ) : null}
            <Text variant="caption" tone="muted">
              If the card keeps failing, go back and record a cash or other payment instead.
            </Text>
          </>
        ) : null}
        {/* The escape hatch, and it is NEVER disabled. A spinner with every
            button dead is what stranded staff at `preparing`; the same trap
            survived one stage later at `collecting`, where the only way out was
            a gesture nobody signposts — the sheet's grabber or backdrop. Both
            stages now cancel the attempt and return to a state staff can act
            from, rather than leaving the sheet. */}
        <Button
          label={canCancelAttempt ? 'Cancel' : 'Back'}
          variant="ghost"
          onPress={() => {
            if (stage === 'collecting') {
              cancelCollect();
              return;
            }
            if (stage === 'preparing') {
              cancelPrepare();
              return;
            }
            tapToPay.reset();
            onBack();
          }}
          fullWidth
        />
      </View>
    </>
  );
}

// ---------------------------------------------------------------------------
// Bluetooth pairing step (§7A.7 responsibilities, inline to avoid stacking)
// ---------------------------------------------------------------------------

export function ReaderPairingSection({
  onPaired,
  onBack,
}: {
  onPaired: () => void;
  onBack: () => void;
}) {
  const reader = useBluetoothReader();
  /** Which reader was tapped, so that row alone shows the progress. */
  const [connectingSerial, setConnectingSerial] = useState<string | null>(null);

  useEffect(() => {
    void reader.scan();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const updating = reader.status === 'updating';
  /**
   * Scanning and connecting were one flag, so tapping a reader left the copy
   * reading "Looking for card readers nearby" and gave the tapped row no
   * feedback at all. Pairing takes several seconds, which read as a dead button.
   */
  const scanning = reader.status === 'scanning';
  const connecting = reader.status === 'connecting';
  // A mandatory firmware install blocks collection and can run for minutes, so
  // it locks the controls rather than letting staff tap into a dead end. A quiet
  // retry (a reader just switched on) re-scans between attempts, so it locks
  // them too.
  const locked = scanning || connecting || updating || reader.retrying;

  return (
    <>
      <Text variant="bodySmall" tone="muted">
        {updating
          ? 'Updating your reader. Keep it nearby and switched on. This can take a few minutes.'
          : reader.retrying
            ? READER_STARTING_UP_MESSAGE
            : connecting
              ? 'Connecting to your reader. This takes a few seconds.'
              : scanning
                ? 'Looking for card readers nearby. Keep the reader switched on.'
                : 'Choose your card reader.'}
      </Text>

      {updating && reader.updateProgress != null ? (
        <Text variant="bodySmall" tone="muted">
          {Math.round(reader.updateProgress * 100)}% complete
        </Text>
      ) : null}

      {reader.error && !updating ? (
        <Text variant="bodySmall" tone="danger">
          {reader.error}
        </Text>
      ) : null}

      <View style={styles.buttons}>
        {reader.discovered.map((r) => (
          <Button
            key={r.serialNumber}
            label={r.label?.trim() ? r.label : r.serialNumber}
            variant="secondary"
            disabled={locked}
            loading={connectingSerial === r.serialNumber}
            onPress={() => {
              setConnectingSerial(r.serialNumber);
              // `connect` resolves false rather than rejecting, so one `then`
              // covers both outcomes. Clear BEFORE handing over: success
              // unmounts this section.
              void reader.connect(r).then((ok) => {
                setConnectingSerial(null);
                if (ok) onPaired();
              });
            }}
            fullWidth
          />
        ))}
        <Button
          label="Scan again"
          variant="ghost"
          loading={scanning}
          disabled={locked}
          onPress={() => void reader.scan()}
          fullWidth
        />
        {/* Never disabled. Going back does not disconnect the reader, so it
            cannot interrupt (or brick) a firmware install — and a locked Back
            during a stalled install left staff with nothing to press at all. */}
        <Button label="Back" variant="ghost" onPress={onBack} fullWidth />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.lg,
  },
  header: {
    gap: spacing.xs,
  },
  successBlock: {
    gap: spacing.xs,
  },
  notice: {
    gap: spacing.xs,
  },
  buttons: {
    gap: spacing.sm,
  },
  refundRow: {
    gap: spacing.xs,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
