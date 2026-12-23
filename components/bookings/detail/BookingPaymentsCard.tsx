import type { Dispatch, SetStateAction } from 'react';
import { StyleSheet, View } from 'react-native';

import { BookingPaymentHistory } from '@/components/bookings/BookingPaymentHistory';
import { BookingPriceSummary } from '@/components/bookings/BookingPriceSummary';
import type { DepositTarget } from '@/components/bookings/DepositSheet';
import { VisitPayLinkNote } from '@/components/bookings/VisitPayLinkNote';
import { Button } from '@/components/ui/Button';
import { CollapsibleCard } from '@/components/ui/CollapsibleCard';
import { Text } from '@/components/ui/Text';
import type { BookingDetailView } from '@/lib/booking/booking-detail-view-model';
import { TERMINAL_STATUSES } from '@/lib/booking/booking-detail-format';
import { formatTimelineEventTime } from '@/lib/booking/booking-timeline';
import { moneyHeaderLabel } from '@/lib/booking/money-display-view';
import { serverKeepFrom } from '@/lib/booking/server-deposit-fields';
import { formatPence, formatPositivePence } from '@/lib/format';
import type { useResendConfirmation } from '@/lib/queries/useBookingMutations';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { BookingDetail } from '@/types/booking-detail';

/**
 * The booking detail's "Payments & confirmation" card (codebase health plan 5.4.4): the price
 * summary, an in-flight card payment, the card hold or deposit, what an owed deposit waits for, the
 * in-person payment state and ledger, and the money and resend actions. Moved verbatim from
 * `BookingDetailContent`; it draws nothing when there is nothing to say.
 */
type BookingPaymentsCardProps = {
  booking: BookingDetail;
  /** The panel's view model. */
  view: BookingDetailView;
  /** When the panel opened: "can still self-cancel" is judged against it. */
  openedAt: number;
  openTakePayment: () => void;
  openRefund: () => void;
  setDepositTarget: Dispatch<SetStateAction<DepositTarget | null>>;
  resend: Pick<ReturnType<typeof useResendConfirmation>, 'isPending'>;
  resendArmed: boolean;
  handleResend: () => void;
};

export function BookingPaymentsCard({
  booking,
  view,
  openedAt,
  openTakePayment,
  openRefund,
  setDepositTarget,
  resend,
  resendArmed,
  handleResend,
}: BookingPaymentsCardProps) {
  const { colors } = useTheme();
  const {
    guestName, shownDepositStatus, canResend, hasDeposit, cardHoldState, money, paidInFull,
    depositLabel, canAddCard, cardHoldHasActions, canTakePayment, paymentStateLabel,
    hasPendingCard, pendingCardPence, pendingCardStale, paymentHistory, posCheckout,
    showInPersonRefund, onlyRecordedToRemove, showDepositActions, owedDepositLine, priceRows,
  } = view;

  return (
    showDepositActions ||
    hasDeposit ||
    booking.visit_pay_link ||
    canResend ||
    canTakePayment ||
    priceRows.length > 0 ||
    paymentHistory.length > 0 ||
    booking.cancellation_deadline ? (
      <CollapsibleCard
        title="Payments & confirmation"
        summary={
          // An in-flight card payment outranks everything else on the header:
          // it is the one fact that changes what staff should do next.
          hasPendingCard
            ? pendingCardStale
              ? 'Card payment unconfirmed'
              : 'Card payment processing'
            : cardHoldState
              ? cardHoldState.pill?.label ?? 'Card'
              : // The outstanding balance is the most actionable money fact, so it
                // shows on the collapsed header rather than only inside (none on a
                // cancelled or no-show booking, which owes nothing).
                moneyHeaderLabel(money)
        }
        defaultExpanded={
          hasPendingCard ||
          (cardHoldState
            ? cardHoldState.kind === 'awaiting_card' || cardHoldHasActions
            : booking.deposit_status === 'Pending')
        }>
        <View style={styles.manage}>
          {/* A visit across businesses on one pay link: what it covers and what is still owed. */}
          {booking.visit_pay_link ? <VisitPayLinkNote link={booking.visit_pay_link} /> : null}
          {/* What the visit costs, what has been paid, what is left. */}
          <BookingPriceSummary rows={priceRows} currency={money.currency} />
          {hasPendingCard ? (
            <View style={styles.cardStack}>
              <Text variant="bodyMedium" color={colors.warning}>
                {pendingCardStale ? 'Card payment unconfirmed' : 'Card payment processing'}
                {pendingCardPence > 0 ? ` · ${formatPence(pendingCardPence)}` : ''}
              </Text>
              {/* Two registers: "wait a moment" vs "stop waiting, here is where
                  to find out". Nothing in the app can settle a stuck row (see
                  Docs/TAP_TO_PAY.md, "Backend requirements"), so the stale copy
                  has to name the places that can answer. */}
              <Text variant="caption" tone="muted">
                {pendingCardStale
                  ? 'This started a while ago and has not been confirmed, so it may or may not have gone through. Check the payment history below, or the payment in your Stripe dashboard, before taking another card payment.'
                  : "This usually clears within a few seconds. Don't take another payment until it does. If it is still here in a few minutes, check the payment in your Stripe dashboard before collecting again."}
              </Text>
            </View>
          ) : null}
          {cardHoldState ? (
            <>
              <View style={styles.detailRow} testID="card-section">
                <Text variant="bodySmall" tone="muted">
                  Card
                </Text>
                <Text variant="bodyMedium" style={styles.detailValue}>
                  {cardHoldState.pill?.label ?? 'Card'}
                </Text>
              </View>
              {cardHoldState.lines.map((line) => (
                <Text key={line} variant="caption" tone="muted">
                  {line}
                </Text>
              ))}
            </>
          ) : hasDeposit ? (
            <View style={styles.detailRow}>
              <Text variant="bodySmall" tone="muted">
                {paidInFull ? 'Payment' : 'Deposit'}
              </Text>
              <Text variant="bodyMedium" style={styles.detailValue}>
                {depositLabel
                  ? `${depositLabel}${shownDepositStatus ? ` · ${shownDepositStatus}` : ''}`
                  : shownDepositStatus ?? 'Unknown'}
              </Text>
            </View>
          ) : null}
          {owedDepositLine ? (
            <Text variant="caption" color={colors.warning} testID="deposit-owed-line">
              {owedDepositLine}
            </Text>
          ) : null}
          {/* In-person payment state — neutral information, never a nag or a
              required action (§3.4 rule 4). */}
          {paymentStateLabel &&
          (booking.payment_state === 'paid' ||
            booking.payment_state === 'refunded' ||
            booking.payment_state === 'partially_paid') ? (
            <View style={styles.detailRow}>
              <Text variant="bodySmall" tone="muted">
                Payment
              </Text>
              <Text variant="bodyMedium" style={styles.detailValue}>
                {paymentStateLabel}
                {booking.amount_paid_pence
                  ? ` · ${formatPositivePence(booking.amount_paid_pence) ?? ''}`
                  : ''}
              </Text>
            </View>
          ) : null}
          {/* Every ledger row, so end-of-day reconciliation and a failed or
              stuck attempt are both visible without opening a sheet. */}
          <BookingPaymentHistory rows={paymentHistory} />
          {/* Take payment (Tap to Pay / card reader / cash). Optional, per
              appointment: nothing depends on it and nothing auto-opens it. */}
          {canTakePayment && !posCheckout ? (
            <Button label="Take payment" fullWidth onPress={openTakePayment} />
          ) : null}
          {/* Beside the ledger it acts on, rather than two unsignposted taps
              behind a button labelled "Paid". */}
          {showInPersonRefund ? (
            <Button
              label={onlyRecordedToRemove ? 'Remove a payment' : 'Refund a payment'}
              variant="ghost"
              fullWidth
              onPress={openRefund}
            />
          ) : null}
          {showDepositActions ? (
            // No "Take deposit / payment" label any more: since R21-1 this button
            // only appears when the booking HAS a deposit to settle or refund, so
            // the no-deposit label could never be reached. Taking money on a
            // booking that never owed a deposit is the in-person payment button.
            <Button
              label={cardHoldState ? 'Card actions' : paidInFull ? 'Payment actions' : 'Deposit actions'}
              variant="secondary"
              fullWidth
              onPress={() =>
                setDepositTarget({
                  id: booking.id,
                  guestName,
                  amountPence: booking.deposit_amount_pence,
                  status: booking.deposit_status,
                  paidInFull,
                  currency: money.currency,
                  cardHold: cardHoldState,
                  visitId: booking.group_booking_id ?? booking.id,
                  canAddCard,
                  bookingStatus: booking.status,
                  linkedVisitId: booking.linked_visit_id ?? null,
                  wholeVisit: Boolean(booking.group_booking_id),
                  owedLine: owedDepositLine,
                  paidInCash: booking.deposit_taken_in_cash === true,
                  serverKeep: serverKeepFrom(booking),
                })
              }
            />
          ) : null}
          {canResend ? (
            <Button
              label={resendArmed ? 'Tap to confirm resend' : 'Resend confirmation'}
              variant="secondary"
              fullWidth
              loading={resend.isPending}
              onPress={handleResend}
            />
          ) : null}
          {/* Only while the booking is live: a cancelled, completed or no-show
              booking is past the question. A passed deadline says so rather
              than promising something the guest can no longer do. */}
          {booking.cancellation_deadline && !TERMINAL_STATUSES.has(booking.status) ? (
            <Text variant="caption" tone="muted">
              {Date.parse(booking.cancellation_deadline) > openedAt
                ? 'Client can self-cancel until '
                : 'Client self-cancellation closed '}
              {formatTimelineEventTime(booking.cancellation_deadline)}
            </Text>
          ) : null}
        </View>
      </CollapsibleCard>
    ) : null
  );
}

const styles = StyleSheet.create({
  cardStack: {
    gap: spacing.sm,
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
  manage: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
});
