import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/index';

/**
 * Part of a screen that could not be read, said where its list would have been, with a way to ask
 * again. Use it before any "none" message: an unanswered question is not an empty answer.
 * (`ErrorState` is the same for a whole screen.)
 */
export function InlineLoadError({
  message = 'We could not load this. Check your connection and try again.',
  onRetry,
}: {
  message?: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.wrap}>
      <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
        {message}
      </Text>
      <Button label="Try again" variant="secondary" size="sm" onPress={onRetry} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, paddingVertical: spacing.xs },
  button: { alignSelf: 'flex-start' },
});
