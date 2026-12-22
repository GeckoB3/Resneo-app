/**
 * After a calendar was given hours past the business's own, the offer to open the business for
 * longer too (UX audit AS-4; the web's `BusinessHoursOffer`). Nothing changes until the button is
 * pressed, and only an admin gets one: anyone else is told who to ask.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { businessOfferCopy, extensionLines, type BusinessOffer } from '@/lib/calendar/hours-offer';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { useOpenBusinessForLonger } from '@/lib/queries/useOpenBusinessForLonger';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

export function BusinessHoursOffer({
  offer,
  on,
  calendarName,
  canChange,
  onDismiss,
}: {
  offer: BusinessOffer;
  /** Every week, or only on the offer's dates. */
  on: 'week' | 'dates';
  /** Null when the hours were given to every calendar at once. */
  calendarName: string | null;
  canChange: boolean;
  onDismiss: () => void;
}) {
  const { colors } = useTheme();
  const open = useOpenBusinessForLonger();
  const [error, setError] = useState<string | null>(null);
  const copy = businessOfferCopy(offer, calendarName);

  if (open.isSuccess) {
    return (
      <View accessibilityRole="alert" style={[styles.card, { backgroundColor: colors.successSurface, borderColor: colors.success }]}>
        <Text variant="bodySmall">Done. Your business is open at these times too, so clients can book them.</Text>
        <Button label="Close" size="sm" variant="secondary" onPress={onDismiss} style={styles.start} />
      </View>
    );
  }

  const apply = () => {
    setError(null);
    open.mutate(
      { offer, on },
      {
        onSuccess: () => hapticSuccess(),
        onError: (e) => {
          hapticWarning();
          setError(e instanceof ApiError ? e.message : 'We could not change your business hours. Please try again.');
        },
      },
    );
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      <Text variant="bodyMedium" accessibilityRole="alert">
        {copy.message}
      </Text>
      {canChange ? (
        <>
          <View>
            {extensionLines(offer.days).map((line) => (
              <Text key={line} variant="caption" tone="secondary">
                {`Business hours, ${line}`}
              </Text>
            ))}
          </View>
          {copy.also ? <Text variant="bodySmall">{copy.also}</Text> : null}
        </>
      ) : (
        <Text variant="bodySmall">Ask an admin to open the business for longer if clients should be able to book then.</Text>
      )}
      {error ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {canChange ? <Button label={error ? 'Try again' : copy.button} loading={open.isPending} onPress={apply} fullWidth /> : null}
      <Button
        label={canChange ? 'Leave as it is' : 'Dismiss'}
        variant="ghost"
        disabled={open.isPending}
        onPress={onDismiss}
        fullWidth
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: spacing.base },
  start: { alignSelf: 'flex-start' },
});
