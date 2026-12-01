import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { ROLES_COPY } from '@/lib/roles/roles';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Hidden on a visit shared with a colleague (web QA BKG-B-F16): the colleague's services never
 * reach the booking screen, so the server says how many there are (`visit_hidden_booking_count`).
 * Only this person's own Start and Complete are offered; this says why the rest are not.
 */
export function visitPartHidden(booking: { visit_hidden_booking_count?: number }): boolean {
  return (booking.visit_hidden_booking_count ?? 0) > 0;
}

export function VisitPartHiddenNote() {
  const { colors } = useTheme();
  return (
    <View
      testID="visit-part-hidden-note"
      style={[styles.note, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
      <SymbolView name={{ ios: 'lock.fill', android: 'lock', web: 'lock' }} tintColor={colors.textMuted} size={14} />
      <Text variant="bodySmall" tone="secondary" style={styles.text}>
        {ROLES_COPY['diary.visitPartHidden']}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
  },
  text: { flex: 1 },
});
