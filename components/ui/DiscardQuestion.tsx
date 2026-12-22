import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/index';

/** The words of the question. Every field has a default that suits any form. */
export type DiscardCopy = {
  title?: string;
  message?: string;
  /** The button that throws the changes away. */
  discardLabel?: string;
  /** The button that goes back to the form. */
  keepLabel?: string;
};

export const DISCARD_TITLE = 'Discard your changes?';
export const DISCARD_MESSAGE = "You have changes that aren't saved.";
export const DISCARD_LABEL = 'Discard changes';
export const KEEP_EDITING_LABEL = 'Keep editing';

/**
 * "Discard your changes?": the one question asked before unsaved work is thrown away, in a sheet
 * (drawn by `Sheet` over its own content) and on a screen (in a sheet of its own). Use the hooks in
 * `DiscardGuard`, not this.
 */
export function DiscardQuestion({
  title = DISCARD_TITLE,
  message = DISCARD_MESSAGE,
  discardLabel = DISCARD_LABEL,
  keepLabel = KEEP_EDITING_LABEL,
  onKeep,
  onDiscard,
}: DiscardCopy & { onKeep: () => void; onDiscard: () => void }) {
  return (
    <View style={styles.body} accessibilityRole="alert">
      <Text variant="subheading" accessibilityRole="header">
        {title}
      </Text>
      <Text variant="bodySmall" tone="secondary">
        {message}
      </Text>
      {/* One above the other: side by side, "Discard changes" does not fit at larger text sizes. */}
      <View style={styles.actions}>
        <Button label={keepLabel} onPress={onKeep} fullWidth />
        <Button label={discardLabel} variant="danger" onPress={onDiscard} fullWidth />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm },
  actions: { gap: spacing.sm, paddingTop: spacing.sm },
});
