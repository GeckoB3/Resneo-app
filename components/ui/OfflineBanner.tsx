import { useNetInfo } from '@react-native-community/netinfo';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/Text';
import { useOfflineDiaryShowing } from '@/lib/offline-diary/banner-state';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Thin top banner shown when the device has no network connection, so staff
 * know a booking change may not have saved. Rendered by the staff (app) layout
 * above EVERY staff screen (AP-7; it used to be the four tabs only), ABOVE the
 * per-screen SafeAreaView, so it must clear the status bar itself (otherwise its
 * text paints under the notch on edge-to-edge devices). The screens below read
 * their insets from a nested SafeAreaProvider, so their top inset (a native
 * header's included) collapses while the banner shows. Payment screens add their
 * own line and hold the payment (`OfflinePaymentNotice`).
 */
export function OfflineBanner() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { isConnected } = useNetInfo();
  // The saved offline diary says it all in its own banner (AP-7, Phase 6).
  const diaryBannerShown = useOfflineDiaryShowing();

  // `isConnected` is null until the first reading — only warn when explicitly offline.
  if (isConnected !== false || diaryBannerShown) {
    return null;
  }

  return (
    <View
      style={[
        styles.banner,
        {
          paddingTop: insets.top + spacing.sm,
          backgroundColor: colors.warningSurface,
          borderBottomColor: colors.warning,
        },
      ]}>
      <Text variant="caption" color={colors.warning} style={styles.text}>
        You&apos;re offline. Changes won&apos;t save until you reconnect.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  text: {
    textAlign: 'center',
  },
});
