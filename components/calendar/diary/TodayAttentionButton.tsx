import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { useNeedsAttentionCount } from '@/lib/queries/useNeedsAttentionCount';
import { attentionBadgeLabel, todayButtonLabel } from '@/lib/today/needs-attention';
import { useTheme } from '@/theme/useTheme';

/**
 * The Calendar toolbar's sun icon, which opens Today, with the count of things there that need
 * someone to act (AP-6): fees to charge, deletion requests, the Stripe warning, bookings waiting
 * for a card or a deposit, leaving out any notice dismissed on Today. The count is in the button's name for
 * screen readers; the badge is decoration.
 */
export function TodayAttentionButton() {
  const router = useRouter();
  const { colors } = useTheme();
  const count = useNeedsAttentionCount();
  const badge = attentionBadgeLabel(count);
  return (
    <View>
      <IconButton
        icon={{ ios: 'sun.max', android: 'wb_sunny', web: 'wb_sunny' }}
        accessibilityLabel={todayButtonLabel(count)}
        variant="bordered"
        onPress={() => router.push('/today')}
      />
      {badge ? (
        <View
          testID="today-attention-badge"
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.badge, { backgroundColor: colors.danger, borderColor: colors.surfaceRaised }]}>
          <Text variant="caption" fixedLayout color={colors.onDanger} style={styles.badgeText}>
            {badge}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
  },
});
