/**
 * A cancelled booking still holding a deposit paid in cash (web QA PAY-A-F17): the server never
 * refunds cash, so staff say what happened to it, "Give back cash" (`refund_cash`) or "Keep it"
 * (`keep_deposit`) on `POST /api/venue/bookings/[id]/deposit`. Shown on the booking screen, as the
 * web's booking screen shows it, and to a linked business that cancelled the booking on its
 * partner's calendar (web R1125-F4), naming the business that holds the cash. Same words as the web
 * (`cashDepositToSettleText`), and "Give back cash" asks first, as the web does.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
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

/** The question "Give back cash" asks first (the web's words). */
export interface GiveBackCashConfirm {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
}

/**
 * The web's confirmation for "Give back cash": on the booking screen it names the client; on a
 * partner's booking it says which business gave the cash back.
 */
export function giveBackCashConfirm(input: {
  guestName: string | null | undefined;
  amountLabel: string | null;
  holderName?: string | null;
}): GiveBackCashConfirm {
  const amount = input.amountLabel ? `${input.amountLabel} ` : '';
  const holder = input.holderName?.trim();
  return {
    title: 'Give back cash',
    message: holder
      ? `Record that ${holder} gave the client their ${amount}deposit back in cash? It is recorded as refunded.`
      : `Give ${input.guestName?.trim() || 'the client'} their ${amount}deposit back in cash? It is recorded as refunded.`,
    confirmLabel: input.amountLabel ? `Give back ${input.amountLabel}` : 'Give it back',
    cancelLabel: 'Not yet',
  };
}

export function CashDepositToSettleChoice({
  text,
  amountLabel,
  confirm,
  loading,
  onGiveBack,
  onKeep,
  onLater,
}: {
  text: string;
  amountLabel: string | null;
  /** "Give back cash" asks this first; only "Give back" calls `onGiveBack`. */
  confirm: GiveBackCashConfirm;
  loading?: boolean;
  onGiveBack: () => void;
  onKeep: () => void;
  onLater?: () => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <View style={styles.choice} testID="cash-deposit-to-settle">
      <ConfirmSheet
        visible={confirmOpen}
        title={confirm.title}
        message={confirm.message}
        confirmLabel={confirm.confirmLabel}
        cancelLabel={confirm.cancelLabel}
        destructive={false}
        loading={loading}
        onConfirm={() => {
          setConfirmOpen(false);
          onGiveBack();
        }}
        onClose={() => setConfirmOpen(false)}
      />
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
            onPress={() => setConfirmOpen(true)}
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
