/**
 * The staff confirm step's confirmation (codebase health plan 5.4.7): shown once the booking is
 * made, with what happened to the deposit, card request or visit pay link, the compliance and
 * availability notes, and View booking and Book another. Moved verbatim from `ConfirmStep.tsx`.
 */
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AvailabilityOverrideWarnings } from '@/components/booking-wizard/AvailabilityOverrideControls';
import { StaffCardConfirmation, staffCardConfirmationView } from '@/components/booking-wizard/StaffCardConfirmation';
import { StaffPaymentLinkLines } from '@/components/booking-wizard/StaffPaymentLinkLines';
import { useBookingMade, useCloseBookingForm } from '@/components/booking-wizard/booking-form-shell';
import type { BookingConfirmation } from '@/components/booking-wizard/useConfirmCreate';
import { ComplianceWarningNotice } from '@/components/compliance/ComplianceWarningNotice';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { CARD_STATE_WAITING, staffCardHoldFeeLine } from '@/lib/booking/card-hold';
import { staffDepositCancelOnLine, staffDepositKeptLine } from '@/lib/booking/staff-deposit-deadline';
import { formatPence } from '@/lib/format';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

const formatMoney = (pence: number): string => formatPence(pence) ?? 'Unknown';

export function SummaryRow({ label, value }: { label: string; value: string }) {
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
/** Inline confirmation view shown after a booking is created. */
export function BookingConfirmationView({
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
  useBookingMade(true);
  const close = useCloseBookingForm();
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
        {/* A walk-in need not leave a name: say so, not an empty row. */}
        <SummaryRow label="Client" value={confirmation.guest_name.trim() || (confirmation.walk_in ? 'Walk-in' : 'No name given')} />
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
        <AvailabilityOverrideWarnings
          warnings={confirmation.availability_override_warnings}
          person={confirmation.practitioner_name}
          service={confirmation.service_name}
          walkIn={Boolean(confirmation.walk_in)}
        />
      ) : null}

      <View style={styles.confirmationActions}>
        {/* Done first: at the desk the booking is made and the next thing is the diary (AD-2). */}
        {close ? <Button label="Done" fullWidth onPress={close} /> : null}
        <Button label="View booking" variant={close ? 'secondary' : 'primary'} fullWidth onPress={onViewBooking} />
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

const styles = StyleSheet.create({
  cancellationNote: {
    marginTop: spacing.sm,
  },
  confirmationActions: {
    gap: spacing.md,
  },
  confirmationContainer: {
    gap: spacing.lg,
    paddingBottom: spacing.xl,
  },
  confirmationHeader: {
    gap: spacing.xs,
  },
  depositNotice: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    padding: spacing.md,
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  flex: {
    flex: 1,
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
  serviceHeader: {
    gap: 2,
    paddingBottom: spacing.sm,
    marginBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
