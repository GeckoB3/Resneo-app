import { StyleSheet, View } from 'react-native';

import { MoreRow } from '@/components/more/MoreRow';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SearchBar } from '@/components/ui/SearchBar';
import { Text } from '@/components/ui/Text';
import { ASSISTANT_COPY } from '@/lib/assistant/copy';
import type { Destination } from '@/lib/navigation/more-destinations';
import { spacing } from '@/theme/index';

/** The find-a-screen field at the top of More, beside Ask ResNeo (UX audit AS-10). */
export function MoreSearchField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  return (
    <SearchBar
      value={value}
      onChangeText={onChange}
      placeholder="Find a setting or screen"
      accessibilityLabel="Find a setting or screen"
    />
  );
}

/** What was found, in place of the tab's lists while something is typed. */
export function MoreSearchResults({
  term,
  results,
  onOpen,
  onAsk,
}: {
  term: string;
  results: readonly Destination[];
  onOpen: (dest: Destination) => void;
  /** Opens Ask ResNeo; null where the business does not have it. */
  onAsk: (() => void) | null;
}) {
  if (results.length === 0) {
    return (
      <Card>
        <View style={styles.none} accessibilityLiveRegion="polite">
          <Text variant="bodyMedium">{`Nothing found for "${term.trim()}"`}</Text>
          <Text variant="bodySmall" tone="muted">
            {onAsk
              ? 'Try another word, or ask in your own words.'
              : 'Try another word, such as "hours" or "reminder".'}
          </Text>
          {onAsk ? <Button label={ASSISTANT_COPY.launcher} variant="secondary" onPress={onAsk} /> : null}
        </View>
      </Card>
    );
  }
  return (
    <Card padded={false}>
      {results.map((dest, index) => (
        <MoreRow
          key={dest.id}
          isFirst={index === 0}
          icon={dest.icon}
          tile={dest.tile}
          label={dest.label}
          hint={dest.hint}
          external={dest.external}
          onPress={() => onOpen(dest)}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  none: { gap: spacing.sm },
});
