import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import type { AvailabilityTab } from '@/lib/availability/availability-tabs';
import { fonts, minTouchTarget, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** How much of the tab before the chosen one stays in sight, as the way back to it. */
const NEIGHBOUR_PEEK = 72;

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
  const strip = useRef<ScrollView>(null);
  const lefts = useRef<Partial<Record<AvailabilityTab, number>>>({});
  /** The chosen tab is read whole: the last one runs off the edge of a phone. */
  const bringIntoView = (key: AvailabilityTab) => {
    const left = lefts.current[key];
    if (left !== undefined) strip.current?.scrollTo({ x: Math.max(0, left - NEIGHBOUR_PEEK), animated: true });
  };
  return (
    <View style={[styles.tabStrip, { borderBottomColor: colors.border }]}>
      <ScrollView
        ref={strip}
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
              onLayout={(e) => {
                lefts.current[t.key] = e.nativeEvent.layout.x;
                // Opened on this tab, from a link.
                if (selected) bringIntoView(t.key);
              }}
              onPress={() => {
                onChange(t.key);
                bringIntoView(t.key);
              }}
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
