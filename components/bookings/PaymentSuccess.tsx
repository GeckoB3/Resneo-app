import { Share, StyleSheet, View } from 'react-native';

import { PaymentReceiptNote } from '@/components/bookings/PaymentReceiptNote';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { formatPence } from '@/lib/format';
import { cardReceiptText, type CardReceipt } from '@/lib/payments/card-outcome';
import { spacing } from '@/theme/index';

/** What was just collected, for the success screen (§7.8). */
export type PaymentSuccessInfo = {
  amountPence: number | null;
  /** Card payments email a receipt from the webhook, to a client with an email; cash and refunds do not. */
  receiptByEmail: boolean;
  heading: string;
  /** Left to pay after a partial collection; null when it can't be worked out. */
  remainingPence: number | null;
  /** Card payments only: what "Share receipt" sends (Apple 5.10). */
  receipt?: CardReceipt;
  /** The line under the heading, where the usual "once the payment is confirmed" does not fit. */
  note?: string;
};

/** Open the share sheet with a card receipt. Never throws: sharing is optional. */
export function shareCardReceipt(receipt: CardReceipt) {
  void Share.share({ message: cardReceiptText(receipt) }).catch(() => {
    // Dismissed, or no share targets. Nothing to recover.
  });
}

type PaymentSuccessProps = {
  success: PaymentSuccessInfo;
  /** `guestEmail`: null when there is none, absent when this person may not see it (MO-5). */
  target: { guestName: string; guestEmail?: string | null; guestId?: string | null };
  onDone: () => void;
};

/** The last step of the Take payment sheet: what was taken, what is left, and the receipt. */
export function PaymentSuccess({ success, target, onDone }: PaymentSuccessProps) {
  const { receipt } = success;
  // A card payment for a client with no email on file: the server sends nothing (MO-5).
  const noReceiptSent = Boolean(success.receiptByEmail && receipt && target.guestEmail === null);
  return (
    <>
      <View style={styles.block}>
        <Text variant="title" tone="success">
          {success.amountPence != null ? `${formatPence(success.amountPence)} collected` : success.heading}
        </Text>
        {/* A part payment leaves money on the appointment, and staff are
            about to tell the client they are done. Say what is left. */}
        {success.remainingPence != null && success.remainingPence > 0 ? (
          <Text variant="bodyMedium">{formatPence(success.remainingPence)} is still outstanding.</Text>
        ) : null}
        {success.receiptByEmail ? (
          <PaymentReceiptNote
            guestName={target.guestName}
            guestEmail={target.guestEmail}
            guestId={target.guestId}
          />
        ) : null}
        <Text variant="caption" tone="muted">
          {success.note ?? 'The booking updates in a moment once the payment is confirmed.'}
        </Text>
      </View>
      <View style={styles.buttons}>
        {/* No email on file: sharing is the only way they get one, so it leads. */}
        {receipt && noReceiptSent ? (
          <Button label="Share receipt" onPress={() => shareCardReceipt(receipt)} fullWidth />
        ) : null}
        <Button label="Done" variant={noReceiptSent ? 'secondary' : 'primary'} onPress={onDone} fullWidth />
        {receipt && !noReceiptSent ? (
          <Button label="Share receipt" variant="secondary" onPress={() => shareCardReceipt(receipt)} fullWidth />
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.xs,
  },
  buttons: {
    gap: spacing.sm,
  },
});
