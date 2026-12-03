import { StyleSheet, View } from 'react-native';

import { ChoiceRow } from '@/components/linked/setup/ChoiceRow';
import { Text } from '@/components/ui/Text';
import { hapticSelect } from '@/lib/haptics';
import {
  LOCATION_MODE_CHOICES,
  LOCATION_MODE_LABEL,
  SHOW_TOWN_ONLY_HINT,
  SHOW_TOWN_ONLY_LABEL,
  type LocationMode,
} from '@/lib/venue/location-mode';
import { spacing } from '@/theme/index';

/**
 * "Where do you see clients?" and "Show only my town on my booking page" (FR-4), for the business
 * profile screen. The town-only choice is for a business at its own premises: one that travels
 * already shows only its town, and one online shows no address.
 */
export function VenueLocationFields({
  mode,
  onModeChange,
  townOnly,
  onTownOnlyChange,
}: {
  mode: LocationMode;
  onModeChange: (mode: LocationMode) => void;
  townOnly: boolean;
  onTownOnlyChange: (townOnly: boolean) => void;
}) {
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={LOCATION_MODE_LABEL}>
      <Text variant="label" tone="secondary">
        {LOCATION_MODE_LABEL}
      </Text>
      {LOCATION_MODE_CHOICES.map((choice) => (
        <ChoiceRow
          key={choice.value}
          selected={mode === choice.value}
          title={choice.label}
          summary={choice.hint}
          onPress={() => {
            hapticSelect();
            onModeChange(choice.value);
          }}
        />
      ))}
      {mode === 'premises' ? (
        <ChoiceRow
          kind="checkbox"
          selected={townOnly}
          title={SHOW_TOWN_ONLY_LABEL}
          summary={SHOW_TOWN_ONLY_HINT}
          onPress={() => {
            hapticSelect();
            onTownOnlyChange(!townOnly);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.sm,
  },
});
