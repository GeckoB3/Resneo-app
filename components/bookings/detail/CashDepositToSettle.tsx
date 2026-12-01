/**
 * A cancelled booking still holding a deposit paid in cash (web QA PAY-A-F17): the server never
 * refunds cash, so staff say what happened to it, "Give back cash" (`refund_cash`) or "Keep it"
 * (`keep_deposit`) on `POST /api/venue/bookings/[id]/deposit`. Shown to a linked business that
 * cancelled the booking on its partner's calendar (web R1125-F4), naming the business that holds
 * the cash. Same words as the web (`cashDepositToSettleText`).
 */
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/index';

/** The prompt's sentence. `holderName`: the business holding the cash, when it is not the viewer's. */
export function cashDepositToSettleText(input: {
  guestName: string | null | undefined;
  amountLabel: string | null;
  holderName?: string | null;
}): string {
  const guest = input.guestName?.trim() || 'The client';
  const deposit = input.amountLabel ? `the ${input.amountLabel} deposit` : 'the deposit';
  const holder = input.holderName?.trim();
  if (holder) {
    return `${guest} paid ${deposit} to ${holder} in cash, and ${holder} holds it. The booking is cancelled, so say whether the cash goes back to the client or ${holder} keeps it.`;
  }
  return `${guest} paid ${deposit} in cash. The booking is cancelled, so give the cash back or keep it.`;
}

export function CashDepositToSettleChoice({
  text,
  amountLabel,
  loading,
  onGiveBack,
  onKeep,
  onLater,
}: {
  text: string;
  amountLabel: string | null;
  loading?: boolean;
  onGiveBack: () => void;
  onKeep: () => void;
  onLater?: () => void;
}) {
  return (
    <View style={styles.choice} testID="cash-deposit-to-settle">
      <Text variant="label">Cash deposit</Text>
      <Text variant="bodySmall">{text}</Text>
      <View style={styles.grid}>
        <View style={styles.cell}>
          <Button
            label={amountLabel ? `Give back ${amountLabel} cash` : 'Give back cash'}
            variant="secondary"
            size="sm"
            fullWidth
            loading={loading}
            onPress={onGiveBack}
          />
        </View>
        <View style={styles.cell}>
          <Button label="Keep it" variant="secondary" size="sm" fullWidth loading={loading} onPress={onKeep} />
        </View>
      </View>
      {onLater ? <Button label="Decide later" variant="ghost" size="sm" fullWidth onPress={onLater} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  choice: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  cell: {
    flexBasis: '47%',
    flexGrow: 1,
  },
});
