import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import type { AvailabilityTab } from '@/lib/availability/availability-tabs';
import { fonts, minTouchTarget, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** The tabs across the top of Availability. */
export function AvailabilityTabStrip({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: AvailabilityTab; label: string }[];
  value: AvailabilityTab;
  onChange: (tab: AvailabilityTab) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tabStrip, { borderBottomColor: colors.border }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabStripContent}>
        {tabs.map((t) => {
          const selected = t.key === value;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onChange(t.key)}
              style={({ pressed }) => [
                styles.tab,
                { borderBottomColor: selected ? colors.brand : 'transparent' },
                pressed ? { opacity: 0.7 } : null,
              ]}>
              <Text
                variant="bodyMedium"
                color={selected ? colors.text : colors.textSecondary}
                style={selected ? styles.tabLabelSelected : null}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tabStrip: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabStripContent: {
    paddingHorizontal: spacing.base,
    gap: spacing.base,
  },
  tab: {
    minHeight: minTouchTarget,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 2,
  },
  tabLabelSelected: {
    fontFamily: fonts.bold,
  },
});
