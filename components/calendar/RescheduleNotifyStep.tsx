import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/index';

/** The Reschedule sheet once the move is saved: tell the client, don't, or undo (AD-5). */
export function RescheduleNotifyStep({
  guestName,
  isVisit,
  movedTo,
  undoing,
  onNotify,
  onDone,
  onUndo,
}: {
  guestName: string;
  isVisit: boolean;
  /** "Tue 22 Dec · 14:30", where it is now. */
  movedTo: string;
  undoing: boolean;
  onNotify: () => void;
  onDone: () => void;
  onUndo: () => void;
}) {
  return (
    <View style={styles.body} testID="reschedule-notify">
      <View accessibilityLiveRegion="polite">
        <Text variant="subheading">{isVisit ? 'Visit moved' : 'Booking moved'}</Text>
        <Text variant="bodySmall" tone="secondary">{`Now ${movedTo}.`}</Text>
      </View>
      <Text variant="bodySmall" tone="muted">{`Let ${guestName} know about the change?`}</Text>
      <View style={styles.actions}>
        <Button label={`Notify ${guestName}`} fullWidth disabled={undoing} onPress={onNotify} />
        <Button label="Don't notify" variant="secondary" fullWidth disabled={undoing} onPress={onDone} />
        <Button label="Undo change" variant="ghost" fullWidth loading={undoing} onPress={onUndo} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
  actions: { gap: spacing.sm },
});
