import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { formatBookingTime } from '@/lib/booking/booking-format';
import { formatShortDay } from '@/lib/dates/venue-dates';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** "Tue 22 Dec, 10:15 with Ella" */
export function slotBarText(date: string, time: string, person: string | null): string {
  const when = `${formatShortDay(date)}, ${formatBookingTime(time)}`;
  return person?.trim() ? `${when} with ${person.trim()}` : when;
}

/** When the booking is and who with, at the top of the form, with the way to change it (AD-2). */
export function BookingSlotBar({
  date,
  time,
  person,
  onChange,
}: {
  date: string;
  time: string;
  person: string | null;
  onChange: () => void;
}) {
  const { colors } = useTheme();
  const text = slotBarText(date, time, person);
  return (
    <View
      testID="booking-slot-bar"
      style={[styles.bar, { backgroundColor: colors.brandSubtle, borderColor: colors.brandBorder }]}>
      <Text variant="bodyMedium" style={styles.text}>
        {text}
      </Text>
      <Button
        label="Change"
        accessibilityHint="Choose another day, time or person"
        variant="ghost"
        size="sm"
        onPress={onChange}
      />
    </View>
  );
}

/** The time was put aside on the first page: what happens instead, and the way back to it. */
export function DroppedSlotLine({
  date,
  time,
  person,
  onUse,
}: {
  date: string;
  time: string;
  person: string | null;
  onUse: () => void;
}) {
  return (
    <View style={styles.dropped}>
      <Text variant="bodySmall" tone="muted" style={styles.text}>
        You’ll choose the day, time and person after the service.
      </Text>
      <Button label={`Use ${slotBarText(date, time, person)}`} variant="ghost" size="sm" onPress={onUse} />
    </View>
  );
}

/** On the time step reached from a known slot: the parts of it the list of times cannot change. */
export function OtherSlotChoices({
  onAnotherDay,
  onSomeoneElse,
}: {
  onAnotherDay: () => void;
  /** Omitted when nobody else offers the services, or the person was not part of the slot. */
  onSomeoneElse?: () => void;
}) {
  return (
    <View style={styles.choices}>
      <Button label="Another day" variant="secondary" size="sm" onPress={onAnotherDay} />
      {onSomeoneElse ? (
        <Button label="Someone else" variant="secondary" size="sm" onPress={onSomeoneElse} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
  },
  // Takes the room beside Change, so a long name wraps rather than being cut off.
  text: {
    flex: 1,
    minWidth: 0,
  },
  dropped: {
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
