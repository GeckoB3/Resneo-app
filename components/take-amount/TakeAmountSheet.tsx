import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { OfflinePaymentNotice } from '@/components/payments/OfflinePaymentNotice';
import { ErrorLine, money, PickRow, PosSheet, posStyles } from '@/components/pos/parts';
import { saleHref } from '@/components/pos/useOpenCheckout';
import { NumberPad } from '@/components/take-amount/NumberPad';
import { TakeAmountCard, TakeAmountChecking, TakeAmountSettled } from '@/components/take-amount/TakeAmountCard';
import { CARD_WAY, CASH_WAY, useTakeAmount, type TakeAmount } from '@/components/take-amount/useTakeAmount';
import { Button } from '@/components/ui/Button';
import { useDiscardGuard } from '@/components/ui/DiscardGuard';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { currencySymbol } from '@/lib/format';
import { useIsOffline } from '@/lib/network/useIsOffline';
import { TAKE_AMOUNT_COPY as copy } from '@/lib/pos/take-amount/copy';
import { useVenueContext } from '@/providers/VenueProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** The button that opens "Take an amount". Shown only when the server's `can_take_amount` is true. */
export function TakeAmountButton({ variant = 'secondary' }: { variant?: 'primary' | 'secondary' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button label={copy.open} variant={variant} onPress={() => setOpen(true)} fullWidth />
      {open ? <TakeAmountSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/**
 * "Take an amount" (UX audit MO-2; the web's `TakeAmountDialog`): type it, say what it is for if you
 * like, then how it was paid. Without Checkout it is all done here: cash, one of the business's own
 * ways of paying, or a card on this phone. With Checkout on, the sale opens with its payment choices
 * showing. The money rules are in `useTakeAmount`.
 */
export function TakeAmountSheet({ onClose }: { onClose: () => void }) {
  const take = useTakeAmount(onClose);
  const { optionsQ, options, step } = take;
  const guard = useDiscardGuard({
    dirty: take.unsaved,
    onClose: take.close,
    ...copy.closeWarning,
    discardLabel: copy.closeAnyway,
    keepLabel: copy.keepOpen,
  });

  return (
    <PosSheet visible title={copy.title} {...guard.sheetProps}>
      {!options ? (
        optionsQ.isError || optionsQ.isPaused ? (
          <ErrorState
            message={optionsQ.error instanceof ApiError && optionsQ.error.status > 0 ? optionsQ.error.message : copy.loadError}
            onRetry={() => void optionsQ.refetch()}
          />
        ) : (
          <DetailSkeleton />
        )
      ) : step === 'taken' && take.taken ? (
        <TakenStep take={take} onDone={take.close} />
      ) : step === 'card' && take.held && take.pence ? (
        <CardStep take={take} />
      ) : step === 'checking' && take.held ? (
        <TakeAmountChecking
          saleId={take.held.id}
          busy={take.busy}
          problem={take.problem}
          onAnswer={take.cardNotTaken}
          onEnd={() => void take.endCheck()}
        />
      ) : step === 'pay' ? (
        <PayStep take={take} />
      ) : (
        <AmountStep take={take} checkoutOn={options.checkout_on} />
      )}
    </PosSheet>
  );
}

function AmountStep({ take, checkoutOn }: { take: TakeAmount; checkoutOn: boolean }) {
  const { colors } = useTheme();
  const shown = `${currencySymbol()}${take.text || '0'}`;
  return (
    <View style={posStyles.stack}>
      <View
        accessible
        accessibilityLabel={`${copy.amount}, ${shown}`}
        accessibilityLiveRegion="polite"
        style={[styles.amount, { borderColor: colors.border }]}>
        <Text variant="label" tone="secondary">
          {copy.amount}
        </Text>
        <Text variant="display" tone={take.text ? 'default' : 'muted'} adjustsFontSizeToFit numberOfLines={1}>
          {shown}
        </Text>
      </View>
      <NumberPad value={take.text} onChange={take.changeText} disabled={take.busy} />
      <Input
        label={copy.whatFor}
        accessibilityLabel={copy.whatFor}
        optional
        helper={copy.whatForHelp}
        value={take.whatFor}
        onChangeText={take.changeWhatFor}
        maxLength={120}
        editable={!take.busy}
      />
      <ErrorLine message={take.tooMuch ?? take.problem} />
      <Button
        label={checkoutOn ? copy.toCheckout : copy.next}
        loading={take.busy}
        disabled={!take.pence || take.tooMuch !== null || take.busy}
        onPress={() => void take.next()}
        fullWidth
      />
    </View>
  );
}

function PayStep({ take }: { take: TakeAmount }) {
  const offline = useIsOffline();
  const locked = take.busy || take.unsure;
  const amount = money(take.pence ?? 0);
  return (
    <View style={posStyles.stack}>
      <Text variant="title">{amount}</Text>
      <View style={posStyles.buttons}>
        <Text variant="label">{copy.howPaid}</Text>
        {take.cardHere ? (
          <PickRow
            title={copy.card}
            detail={copy.cardDetail}
            selected={take.way === CARD_WAY}
            disabled={locked}
            onPress={() => take.chooseWay(CARD_WAY)}
          />
        ) : null}
        {[{ id: CASH_WAY, name: copy.cash as string }, ...(take.options?.payment_types ?? [])].map((choice) => (
          <PickRow
            key={choice.id}
            title={choice.name}
            selected={take.way === choice.id}
            disabled={locked}
            onPress={() => take.chooseWay(choice.id)}
          />
        ))}
      </View>
      {take.type ? (
        <Input
          label={copy.reference}
          accessibilityLabel={copy.reference}
          required={take.type.requires_reference}
          optional={!take.type.requires_reference}
          value={take.reference}
          onChangeText={take.setReference}
          maxLength={120}
          editable={!locked}
        />
      ) : null}
      <ErrorLine message={take.problem} />
      <OfflinePaymentNotice />
      <View style={posStyles.buttons}>
        <Button
          label={take.unsure ? copy.tryAgain : take.way === CARD_WAY ? copy.toCard(amount) : copy.record(amount)}
          loading={take.busy}
          disabled={take.busy || offline}
          onPress={() => void take.record()}
          fullWidth
        />
        {take.unsure ? null : (
          <Button label={copy.back} variant="ghost" disabled={take.busy} onPress={() => void take.changeAmount()} fullWidth />
        )}
      </View>
    </View>
  );
}

function CardStep({ take }: { take: TakeAmount }) {
  const { venue } = useVenueContext();
  return (
    <TakeAmountCard
      saleId={take.held!.id}
      sale={take.held!.sale}
      amountPence={take.pence!}
      isAdmin={venue?.current_user_role === 'admin'}
      onFlight={take.trackCard}
      onTaken={take.cardTaken}
      onUnsure={take.cardUnsure}
      onBack={take.cardBack}
    />
  );
}

function TakenStep({ take, onDone }: { take: TakeAmount; onDone: () => void }) {
  const router = useRouter();
  const { venue } = useVenueContext();
  const taken = take.taken!;
  return (
    <View style={posStyles.stack}>
      <View style={posStyles.buttons} accessibilityLiveRegion="polite">
        {taken.byCard ? (
          <TakeAmountSettled saleId={taken.saleId} amountPence={taken.pence} />
        ) : (
          <>
            <Text variant="title">{copy.recorded(money(taken.pence))}</Text>
            <Text variant="bodyMedium">{copy.recordedBody(taken.how)}</Text>
          </>
        )}
      </View>
      <View style={posStyles.buttons}>
        <Button label={copy.done} onPress={onDone} fullWidth />
        <Button label={copy.another} variant="secondary" onPress={take.another} fullWidth />
        {/* A sale taken without Checkout opens for an admin, who may refund it. */}
        {venue?.current_user_role === 'admin' ? (
          <Button
            label={copy.seeSale}
            variant="ghost"
            onPress={() => {
              onDone();
              router.push(saleHref(taken.saleId));
            }}
            fullWidth
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  amount: {
    minHeight: 84,
    gap: spacing.xs,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
  },
});
