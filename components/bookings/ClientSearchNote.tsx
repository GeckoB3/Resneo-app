import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { clientSearchNote } from '@/lib/booking/client-search-copy';
import type { ClientBookingsSearch } from '@/lib/queries/useClientBookingsSearch';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Above the Appointments list while it is searched: what was looked through, in plain words, and a
 * way to try again when part of it could not be read (UX audit AD-4).
 */
export function ClientSearchNote({
  search,
  datesShown,
  linkedShown,
}: {
  search: ClientBookingsSearch;
  /** The dates the list is on, as its toolbar names them. */
  datesShown: string;
  /** Linked businesses' bookings are in the list: they are only the ones on the dates shown. */
  linkedShown: boolean;
}) {
  const { colors } = useTheme();
  if (!search.active) return null;
  if (search.failed) {
    return (
      <View style={styles.row} accessibilityRole="alert">
        <Text variant="caption" tone="danger" style={styles.text}>
          {`We could not look through every date. This is what we found on ${datesShown}.`}
        </Text>
        <Button label="Try again" variant="secondary" size="sm" onPress={search.retry} />
      </View>
    );
  }
  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      {search.loading ? <ActivityIndicator size="small" color={colors.brand} /> : null}
      <Text variant="caption" tone="muted" style={styles.text}>
        {clientSearchNote({ loading: search.loading, moreClients: search.moreClients, datesShown, linkedShown })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
  },
  text: { flex: 1 },
});
