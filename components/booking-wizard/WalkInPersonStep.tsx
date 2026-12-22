import { ScrollView, StyleSheet, View } from 'react-native';

import type { WalkInStep } from '@/components/booking-wizard/useWalkInNow';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Text } from '@/components/ui/Text';
import type { PersonNow } from '@/lib/booking/free-now';
import { plainWarning } from '@/lib/booking/tapped-time';
import { spacing } from '@/theme/index';

/** What is said of a person: free, why not, or that nobody could check. */
function personLine(person: PersonNow, service: string, unchecked: boolean): string {
  if (unchecked) return 'Not checked';
  if (person.free) return 'Free now';
  if (person.refused) return person.refused;
  return [...new Set(person.warnings.map((w) => plainWarning(w, person.name, service)))].join(' ');
}

/**
 * A walk-in for "Any available" when nobody is free, when it could not be checked, or when staff
 * want someone other than the person it chose (UX audit AD-3): everyone who offers the service, what
 * they are doing now, and staff decide.
 */
export function WalkInPersonStep({
  step,
  busy,
  error,
  onChoose,
  onRetry,
}: {
  step: WalkInStep;
  /** A choice is being checked. */
  busy: boolean;
  error: string | null;
  onChoose: (person: PersonNow) => void;
  onRetry: () => void;
}) {
  if (step.status === 'checking') return <LoadingState message="Finding who is free now…" />;
  const unchecked = step.status === 'failed';
  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      <Text variant="heading" accessibilityRole="header">
        {step.status === 'nobody' ? `Nobody is free now for ${step.serviceName}` : `Who is ${step.serviceName} with?`}
      </Text>
      {unchecked ? (
        <ErrorState message="We could not check who is free. Try again, or choose who it is with." onRetry={onRetry} />
      ) : step.status === 'nobody' ? (
        <Text variant="bodySmall" tone="muted">
          Choose who to book it with anyway, or go back and pick a time.
        </Text>
      ) : null}
      {error ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {step.asked.map((person) => (
        <Card key={person.id}>
          <View style={styles.row}>
            <View style={styles.text}>
              <Text variant="bodyMedium">{person.name}</Text>
              <Text variant="bodySmall" tone="muted">
                {personLine(person, step.serviceName, unchecked)}
              </Text>
            </View>
            {/* Something the override cannot lift: they are listed, so nobody wonders where they went. */}
            {person.refused && !unchecked ? null : (
              <Button
                label={person.free || unchecked ? 'Choose' : 'Book anyway'}
                accessibilityLabel={`${person.free || unchecked ? 'Choose' : 'Book anyway with'} ${person.name}`}
                variant="secondary"
                size="sm"
                disabled={busy}
                onPress={() => onChoose(person)}
              />
            )}
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
});
