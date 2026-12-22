import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PosCheckoutButton } from '@/components/pos/PosCheckoutButton';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { ACTION_COLORS, primaryActionColors } from '@/lib/booking/booking-action-colors';
import { NEXT_ACTION_COPY, type NextAction } from '@/lib/booking/next-action';
import { hapticTap } from '@/lib/haptics';
import { minTouchTarget, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** One entry of the bar's More menu (Call, Email, Reschedule, Modify, Rebook, New for client). */
export interface MoreAction {
  key: string;
  label: string;
  icon: SymbolViewProps['name'];
  onPress: () => void;
}

function nextColors(next: NextAction) {
  if (next.kind === 'arrived') return ACTION_COLORS.arrived;
  if (next.kind === 'status') return primaryActionColors(next.target);
  // An ordinary button in the brand colour: moving a booking is not a step of the visit.
  if (next.kind === 'reschedule') return undefined;
  return ACTION_COLORS.payment;
}

/**
 * The booking's primary action bar, fixed at the bottom of the sheet (DD-16): one large button for
 * the next step (`resolveNextAction`), and More, which opens the rest above the bar. No-show and
 * Cancel are never here (owner decision 7); they stay in the card in the body.
 */
export function BookingActionBar({
  bookingId,
  next,
  loading,
  onNext,
  onOpenedSale,
  more,
}: {
  bookingId: string;
  next: NextAction | null;
  loading: boolean;
  /** Arrived, Start, Complete, Reschedule or Take payment. Check out opens the sale itself. */
  onNext: (next: NextAction) => void;
  onOpenedSale?: () => void;
  more: MoreAction[];
}) {
  const { colors } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  if (!next && more.length === 0) return null;

  return (
    <View
      testID="booking-action-bar"
      style={[styles.bar, { backgroundColor: colors.surfaceRaised, borderTopColor: colors.border }]}>
      {moreOpen && more.length > 0 ? (
        <View testID="booking-more-menu" style={[styles.menu, { borderColor: colors.border }]}>
          {more.map((item, i) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={() => {
                hapticTap();
                setMoreOpen(false);
                item.onPress();
              }}
              style={({ pressed }) => [
                styles.menuRow,
                i > 0 ? { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth } : null,
                { opacity: pressed ? 0.55 : 1 },
              ]}>
              <SymbolView name={item.icon} tintColor={colors.brand} size={20} />
              <Text variant="body" style={styles.menuLabel}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.row}>
        {more.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={moreOpen ? NEXT_ACTION_COPY.close : NEXT_ACTION_COPY.more}
            accessibilityHint={NEXT_ACTION_COPY.moreHint}
            accessibilityState={{ expanded: moreOpen }}
            onPress={() => {
              hapticTap();
              setMoreOpen((open) => !open);
            }}
            style={({ pressed }) => [
              styles.more,
              next ? null : styles.moreWide,
              { borderColor: colors.borderStrong, opacity: pressed ? 0.6 : 1 },
            ]}>
            <SymbolView
              name={
                moreOpen
                  ? { ios: 'xmark', android: 'close', web: 'close' }
                  : { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }
              }
              tintColor={colors.text}
              size={18}
            />
            <Text variant="label">{moreOpen ? NEXT_ACTION_COPY.close : NEXT_ACTION_COPY.more}</Text>
          </Pressable>
        ) : null}
        {next ? (
          <View style={styles.primary}>
            {next.kind === 'checkout' ? (
              <PosCheckoutButton bookingId={bookingId} onOpened={onOpenedSale} size="lg" />
            ) : (
              <Button
                label={next.label}
                size="lg"
                fullWidth
                customColors={nextColors(next)}
                loading={loading}
                onPress={() => onNext(next)}
              />
            )}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  more: {
    minHeight: 52,
    minWidth: minTouchTarget,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  moreWide: {
    flex: 1,
  },
  primary: {
    flex: 1,
  },
  menu: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  menuLabel: {
    flex: 1,
  },
});
