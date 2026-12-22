import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/index';

/**
 * The client picked for a booking, in one line: who they are, and how to choose someone else or
 * correct their details. The full fields stay out of the way unless they are asked for.
 */
export function PickedClientCard({
  name,
  contact,
  onChange,
  onEdit,
}: {
  name: string;
  /** Phone and email, or null for someone who may not see them. */
  contact: string | null;
  /** Choose someone else. Omitted when the booking has to stay with this client (a rebook). */
  onChange?: () => void;
  onEdit?: () => void;
}) {
  return (
    <Card testID="picked-client">
      <Text variant="subheading">{name || 'Unnamed client'}</Text>
      <Text variant="bodySmall" tone="muted">
        {contact === null ? 'Phone and email hidden' : contact || 'No phone or email'}
      </Text>
      {onChange || onEdit ? (
        <View style={styles.actions}>
          {onChange ? (
            <Button label="Change" accessibilityLabel="Change client" variant="ghost" size="sm" onPress={onChange} />
          ) : null}
          {onEdit ? <Button label="Edit details" variant="ghost" size="sm" onPress={onEdit} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
