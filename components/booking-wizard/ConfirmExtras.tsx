import { StyleSheet, View } from 'react-native';

import { AvailabilityOverrideWarnings } from '@/components/booking-wizard/AvailabilityOverrideControls';
import { useCreatingBooking } from '@/components/booking-wizard/booking-form-shell';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/index';

/** Services that go with what is booked: an offer in one line, never a step to get past (AD-2). */
export function FollowOnOffer({ text, onOpen }: { text: string; onOpen: () => void }) {
  const creating = useCreatingBooking();
  return (
    <View style={styles.offer} testID="follow-on-offer">
      <Text variant="bodySmall" tone="secondary" style={styles.offerText}>
        {text}
      </Text>
      <Button label="Add" accessibilityLabel="Add a service that goes with it" variant="secondary" size="sm" disabled={creating} onPress={onOpen} />
    </View>
  );
}

/**
 * Under the summary on the screen that creates an appointment: who a walk-in went to, what the time
 * overrides, and adding to the visit. Each only when there is something to say.
 */
export function ConfirmExtras({
  walkInLine,
  onSomeoneElse,
  overrideWarnings,
  overridePerson = null,
  overrideService = null,
  isWalkIn = false,
  followOn,
  onAddService,
}: {
  /** "Ella is free now, so this walk-in is with Ella." */
  walkInLine: string | null;
  onSomeoneElse?: () => void;
  overrideWarnings: string[] | null;
  overridePerson?: string | null;
  overrideService?: string | null;
  isWalkIn?: boolean;
  followOn: { text: string; onOpen: () => void } | null;
  onAddService?: () => void;
}) {
  const creating = useCreatingBooking();
  return (
    <>
      {walkInLine ? (
        <Card testID="walk-in-person">
          <Text variant="bodySmall">{walkInLine}</Text>
          {onSomeoneElse ? (
            <Button
              label="Choose someone else"
              variant="ghost"
              size="sm"
              disabled={creating}
              onPress={onSomeoneElse}
              style={styles.start}
            />
          ) : null}
        </Card>
      ) : null}
      {overrideWarnings ? (
        <AvailabilityOverrideWarnings
          warnings={overrideWarnings}
          person={overridePerson}
          service={overrideService}
          walkIn={isWalkIn}
        />
      ) : null}
      {followOn ? <FollowOnOffer {...followOn} /> : null}
      {onAddService ? (
        <Button
          label="Add another service"
          variant="ghost"
          size="sm"
          disabled={creating}
          onPress={onAddService}
          style={styles.start}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  offer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  offerText: {
    flex: 1,
    minWidth: 0,
  },
  start: {
    alignSelf: 'flex-start',
  },
});
