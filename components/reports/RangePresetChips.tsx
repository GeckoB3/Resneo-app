import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { spacing } from '@/theme/index';

/** The Reports screen's date ranges: three presets, or dates of your own. */
export type ReportRangeKey = '7d' | '30d' | '90d' | 'custom';

const OPTIONS: readonly { value: ReportRangeKey; label: string }[] = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: 'custom', label: 'Custom' },
];

/**
 * The date chips above the Reports tabs (web UX review AX-9). They are the shared `Chip`, so each
 * is a 44pt target and announces whether it is the range in use ("30 days, selected"); the
 * hand-built chips they replace were about 24pt tall and announced nothing.
 */
export function RangePresetChips({
  value,
  onChange,
}: {
  value: ReportRangeKey;
  onChange: (value: ReportRangeKey) => void;
}) {
  return (
    <View style={styles.row}>
      {OPTIONS.map((option) => (
        <Chip
          key={option.value}
          label={option.label}
          selected={value === option.value}
          onPress={() => onChange(option.value)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
