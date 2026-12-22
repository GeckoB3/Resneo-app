import { SymbolView } from 'expo-symbols';
import { StyleSheet, View, type ColorValue } from 'react-native';

import { Text } from '@/components/ui/Text';
import { tabBadgeLabel } from '@/lib/today/needs-attention';
import { useTheme } from '@/theme/useTheme';

/**
 * The More tab's icon and its count (UX audit VI-18). Four squares rather than three dots, which a
 * badge covered, and the badge starts at the icon's centre and sits above it, so the icon still
 * reads with something waiting.
 *
 * The badge is drawn here rather than as the navigator's `tabBarBadge`: that one is a fixed-size
 * bubble whose number grows with the phone's text size, so at 200% the number fell out and only a
 * red blob covered the icon (found on a phone, 3 Dec 2026). This one grows only to 130%, as the sun
 * icon's badge does. It is hidden from screen readers: the tab's own name says the count.
 */
export function MoreTabIcon({ color, size, count }: { color: ColorValue; size: number; count: number }) {
  const { colors } = useTheme();
  const badge = tabBadgeLabel(count);
  return (
    <>
      <SymbolView
        name={{ ios: 'square.grid.2x2', android: 'grid_view', web: 'grid_view' }}
        tintColor={color}
        size={size}
      />
      {badge ? (
        <View
          testID="more-tab-badge"
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[
            styles.badge,
            { left: size / 2, backgroundColor: colors.danger, borderColor: colors.surfaceRaised },
          ]}>
          <Text variant="caption" fixedLayout color={colors.onDanger} style={styles.badgeText}>
            {badge}
          </Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -8,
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
