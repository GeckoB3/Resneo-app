import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useIsOffline } from '@/lib/network/useIsOffline';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** What a payment screen says while the phone is offline (AP-7). */
export const OFFLINE_PAYMENT_COPY = "You're offline. This payment will not be taken until you reconnect.";

/**
 * Shown on Checkout and the payment screens while the phone is offline, beside a take-payment
 * button that is disabled until the connection is back, so a payment never just spins (AP-7).
 * Renders nothing online.
 */
export function OfflinePaymentNotice() {
  const { colors } = useTheme();
  const offline = useIsOffline();
  if (!offline) return null;
  return (
    <View
      testID="offline-payment-notice"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.notice, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      {/* Body-coloured text on the amber wash: amber text on it is too faint to read. */}
      <Text variant="bodySmall">
        {OFFLINE_PAYMENT_COPY}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
