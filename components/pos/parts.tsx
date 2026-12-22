import { useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet, type SheetDiscardPrompt } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { formatPence } from '@/lib/format';
import { posErrorMessage } from '@/lib/pos/api';
import { posCopyFor, type PosT } from '@/lib/pos/copy';
import { SaleStaleError, type SaleWriteInput, type SaleWriteResult } from '@/lib/queries/usePos';
import { useVenueContext } from '@/providers/VenueProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Small pieces every Checkout screen shares: the copy function with the venue's client word, money
 * text, a tall scrolling sheet, a row of choice chips, a pickable row, an error line, and the
 * sale-write function and its error sentence.
 */

/** One write to the sale on screen (`useSaleWrite`'s `mutateAsync`). */
export type Send = (input: SaleWriteInput) => Promise<SaleWriteResult>;

/** A write's error as a sentence: `stale.dialog` for a stale sale, else the server's own words. */
export function writeError(error: unknown, t: PosT): string {
  if (error instanceof SaleStaleError) return t('stale.dialog');
  return posErrorMessage(error, t('common.saveError'));
}

/** A tappable row inside a sheet. */
export function PickRow({
  title,
  detail,
  selected,
  onPress,
  disabled,
}: {
  title: string;
  detail?: string | null;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.pickRow,
        {
          borderColor: selected ? colors.brand : colors.border,
          backgroundColor: selected ? colors.brandSubtle : colors.surfaceRaised,
          opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
        },
      ]}>
      <Text variant="bodyMedium">{title}</Text>
      {detail ? (
        <Text variant="caption" tone="muted">
          {detail}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Checkout's words with this venue's word for its clients filled in. */
export function usePosT(): PosT {
  const { terminology } = useVenueContext();
  return useMemo(() => posCopyFor(terminology.client), [terminology.client]);
}

/** Pence as money text. Checkout works in pounds only in v1 (POS plan D12). */
export function money(pence: number): string {
  return formatPence(pence) ?? `£${(pence / 100).toFixed(2)}`;
}

/**
 * A Checkout sheet: tall, with its own scroll body so a long form can always be finished (the
 * `fill` + `flex: 1` rule in `sheet-scroll-contract.test.ts`).
 */
export function PosSheet({
  visible,
  onClose,
  title,
  subtitle,
  eyebrow = false,
  headline,
  children,
  footer,
  takeover = false,
  discardPrompt,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string | null;
  /** The title as a small overline above `headline` ("TAKE PAYMENT" over "£49.95 to pay"). */
  eyebrow?: boolean;
  /** A headline under the title that stays put while the body scrolls. */
  headline?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Client mode: the sheet fills the screen and the children draw everything (`Sheet` takeover). */
  takeover?: boolean;
  /** Asked before the sheet closes over something unfinished (`useDiscardGuard`). */
  discardPrompt?: SheetDiscardPrompt;
}) {
  // One tree in both modes: the header and footer come and go around a body that stays put, so the
  // body is never remounted when client mode starts or ends (it holds a card payment in progress).
  return (
    <Sheet visible={visible} onClose={onClose} fill={!takeover} maxHeight="92%" takeover={takeover} discardPrompt={discardPrompt}>
      {takeover ? null : (
        <View style={styles.sheetHeader}>
          {eyebrow ? (
            <Text variant="overline" tone="muted" accessibilityRole="header">
              {title}
            </Text>
          ) : (
            <Text variant="heading">{title}</Text>
          )}
          {headline ?? null}
          {subtitle ? (
            <Text variant="bodySmall" tone="muted">
              {subtitle}
            </Text>
          ) : null}
        </View>
      )}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={takeover ? styles.takeoverBody : styles.sheetBody}
        scrollEnabled={!takeover}
        keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {!takeover && footer ? <View style={styles.footer}>{footer}</View> : null}
    </Sheet>
  );
}

/** A wrapping row of single-choice chips. */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} selected={value === o.value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

export function ErrorLine({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
      {message}
    </Text>
  );
}

/** A label and an amount on one line. */
export function AmountRow({
  label,
  amount,
  strong,
  muted,
}: {
  label: string;
  amount: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <View style={styles.amountRow}>
      <Text variant={strong ? 'label' : 'bodySmall'} tone={muted ? 'muted' : 'default'} style={styles.amountLabel}>
        {label}
      </Text>
      <Text variant={strong ? 'label' : 'bodySmall'} tone={muted ? 'muted' : 'default'}>
        {amount}
      </Text>
    </View>
  );
}

/** A tinted notice block (stale sale, parked, card waiting). */
export function Notice({
  tone = 'info',
  children,
  action,
}: {
  tone?: 'info' | 'warning' | 'success';
  children: ReactNode;
  action?: { label: string; onPress: () => void; loading?: boolean };
}) {
  const { colors } = useTheme();
  const bg = tone === 'warning' ? colors.warningSurface : tone === 'success' ? colors.successSurface : colors.infoSurface;
  const border = tone === 'warning' ? colors.warning : tone === 'success' ? colors.success : colors.info;
  return (
    <View style={[styles.notice, { backgroundColor: bg, borderColor: border }]}>
      <Text variant="bodySmall">{children}</Text>
      {action ? (
        <Button label={action.label} size="sm" variant="secondary" loading={action.loading} onPress={action.onPress} />
      ) : null}
    </View>
  );
}

export const posStyles = StyleSheet.create({
  stack: { gap: spacing.md },
  buttons: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});

const styles = StyleSheet.create({
  sheetHeader: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.xs },
  scroll: { flex: 1 },
  sheetBody: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  // Client mode: the content fills the screen (the card panel's client screens are absolute fill).
  takeoverBody: { flexGrow: 1 },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  amountRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  amountLabel: { flex: 1 },
  notice: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  pickRow: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.xxs },
});
