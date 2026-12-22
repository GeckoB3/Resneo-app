/**
 * The note a screen shows above its controls while the bill has paused changes (SVC-F1, web parity
 * with `BillingLockNotice` in `src/components/providers/VenueBillingLockProvider.tsx`). Renders
 * nothing while unlocked. Someone who can sort the plan out gets a button to Plan; anyone else is
 * told to ask an admin. The server lock stays the backstop.
 */
import { router, type Href } from 'expo-router';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import {
  BILLING_LOCK_ASK_ADMIN,
  billingLockActionLabel,
  billingLockNoticeText,
  billingLockOf,
  billingLockSaveText,
  type VenueBillingLockView,
} from '@/lib/billing/venue-billing-lock';
import { useVenueContext } from '@/providers/VenueProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** Whether the bill has paused changes for this business, from the venue bootstrap. */
export function useVenueBillingLock(): VenueBillingLockView {
  const { venue } = useVenueContext();
  return billingLockOf(venue);
}

export function BillingLockNotice({
  style,
  onOpenPlan,
}: {
  style?: StyleProp<ViewStyle>;
  /** For a notice inside a sheet: open Plan its own way, closing the sheet over it. */
  onOpenPlan?: (href: Href) => void;
}) {
  const { colors } = useTheme();
  const { lock, canFix } = useVenueBillingLock();
  if (!lock) return null;
  return (
    <View
      accessibilityRole="summary"
      testID="billing-lock-notice"
      style={[styles.notice, { backgroundColor: colors.warningSurface, borderColor: colors.warning }, style]}>
      <Text variant="bodySmall">{billingLockNoticeText(lock)}</Text>
      {canFix ? (
        <Button
          label={billingLockActionLabel(lock)}
          size="sm"
          variant="secondary"
          onPress={() => (onOpenPlan ?? router.push)('/manage/plan' as Href)}
        />
      ) : (
        <Text variant="caption" tone="secondary">
          {BILLING_LOCK_ASK_ADMIN}
        </Text>
      )}
    </View>
  );
}

/** The line beside a turned-off Save in an editor sheet. Nothing while unlocked. */
export function BillingLockSaveNote() {
  const { lock } = useVenueBillingLock();
  if (!lock) return null;
  return (
    <Text variant="caption" tone="secondary" testID="billing-lock-save-note">
      {billingLockSaveText(lock)}
    </Text>
  );
}

const styles = StyleSheet.create({
  notice: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
});
