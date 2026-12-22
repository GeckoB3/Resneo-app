import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { CardCollectPanel, type CardCollectPay } from '@/components/pos/SaleCardCollect';
import { ErrorLine, money, posStyles } from '@/components/pos/parts';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { newPaymentAttemptId } from '@/lib/payments/attempt-id';
import { SaleCardError, useSaleCardPayment, type SaleCardResult } from '@/lib/payments/useSaleCardPayment';
import { POS_COPY } from '@/lib/pos/copy';
import { TAKE_AMOUNT_COPY as copy } from '@/lib/pos/take-amount/copy';
import { heldSaleState, settleHeldSale, type HeldSaleState } from '@/lib/pos/take-amount/held-sale';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { invalidateAfterSaleWrite, usePosSale } from '@/lib/queries/usePos';
import { useTheme } from '@/theme/useTheme';
import type { PosSale } from '@/types/pos';

/**
 * Taking the card for "Take an amount" (UX audit MO-2), on the unpaid sale already made for it, with
 * Checkout's own card screen (`CardCollectPanel`) and card collector. It asks for no tip.
 *
 * Must only be mounted when the Terminal SDK is available, as `CardCollectPanel` says.
 */
export function TakeAmountCard({
  saleId,
  sale,
  amountPence,
  isAdmin,
  onFlight,
  onTaken,
  onUnsure,
  onBack,
}: {
  saleId: string;
  /** The sale as it was made; null when the server could not read it back. */
  sale: PosSale | null;
  amountPence: number;
  isAdmin: boolean;
  onFlight: (promise: Promise<unknown> | null) => void;
  onTaken: () => void;
  onUnsure: () => void;
  onBack: () => void;
}) {
  const accessToken = useAccessToken();
  const payment = useSaleCardPayment(saleId);
  const tried = useRef(false);

  const pay: CardCollectPay = (kind, hooks) => {
    const attempt = async (): Promise<SaleCardResult> => {
      let version = sale?.version;
      // A try before this one may have left a payment waiting (its answer was lost, or letting it go
      // failed). The server settles it first, so a second card is never asked for over the first.
      if (tried.current || version === undefined) {
        const settled = await settleHeldSale({ accessToken: accessToken!, saleId });
        if (settled.state === 'paid') {
          return { paymentId: '', amountPence, tipPence: 0, card: null, alreadyPaid: true, cardSave: null };
        }
        if (settled.state !== 'clear') throw new SaleCardError(copy.notCleared, 'not_completed', null);
        version = settled.sale.version;
      }
      if (hooks.shouldStop?.()) throw new SaleCardError(POS_COPY['app.card.cancelled'], 'cancelled', null);
      tried.current = true;
      return payment.mutateAsync({
        clientRequestId: newPaymentAttemptId(),
        version,
        amountPence,
        tipPence: 0,
        readerType: kind === 'tap_to_pay' ? 'tap_to_pay' : 'wisepad',
        ...hooks,
      });
    };
    const running = attempt();
    onFlight(running);
    return running.finally(() => onFlight(null));
  };

  return (
    <CardCollectPanel
      saleId={saleId}
      amountPence={amountPence}
      isAdmin={isAdmin}
      pay={pay}
      onFailure={(e) => {
        if (e instanceof SaleCardError && e.kind === 'unsure') onUnsure();
      }}
      onDone={onTaken}
      onBack={onBack}
    />
  );
}

/**
 * The card's answer was never confirmed: the sale is read until the server knows (it looks the
 * payment up with Stripe itself). Only what is read after this opens counts.
 */
export function TakeAmountChecking({
  saleId,
  busy,
  problem,
  onAnswer,
  onEnd,
}: {
  saleId: string;
  busy: boolean;
  problem: string | null;
  onAnswer: (state: HeldSaleState) => void;
  onEnd: () => void;
}) {
  const { colors } = useTheme();
  const saleQ = usePosSale(saleId, { reports: true });
  const { refetch, isFetchedAfterMount, data } = saleQ;
  const cannotAsk = saleQ.isError || saleQ.isPaused;

  useEffect(() => {
    void refetch();
  }, [refetch]);

  useEffect(() => {
    if (!isFetchedAfterMount || !data) return;
    const state = heldSaleState(data);
    if (state.state !== 'unknown') onAnswer(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- answered once per read of the sale
  }, [isFetchedAfterMount, data]);

  return (
    <View style={posStyles.stack}>
      <View style={posStyles.row} accessibilityLiveRegion="polite">
        {cannotAsk ? null : <ActivityIndicator size="small" color={colors.brand} />}
        <Text variant="heading">{copy.checking}</Text>
      </View>
      <Text variant="bodyMedium">{copy.checkingBody}</Text>
      <ErrorLine message={problem ?? (cannotAsk ? copy.stillChecking : null)} />
      <View style={posStyles.buttons}>
        {cannotAsk ? <Button label={copy.tryAgain} onPress={() => void refetch()} disabled={busy} fullWidth /> : null}
        <Button label={copy.otherWay} variant="secondary" loading={busy} onPress={onEnd} fullWidth />
      </View>
    </View>
  );
}

/** Taken by card: the webhook records it a moment later, and the takings are read again once it has. */
export function TakeAmountSettled({ saleId, amountPence }: { saleId: string; amountPence: number }) {
  const queryClient = useQueryClient();
  const { data } = usePosSale(saleId, { reports: true });
  const paid = data ? heldSaleState(data).state === 'paid' : false;
  useEffect(() => {
    if (paid) invalidateAfterSaleWrite(queryClient, { money: true });
  }, [paid, queryClient]);
  return (
    <>
      <Text variant="title">{copy.cardTaken(money(amountPence))}</Text>
      <Text variant="bodyMedium">{copy.cardTakenBody}</Text>
    </>
  );
}
