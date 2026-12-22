import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { formatBookingTime } from '@/lib/booking/booking-format';
import type { SlotCheckAnswer } from '@/lib/booking/free-now';
import {
  NOT_A_START_TIME,
  plainWarning,
  verdictWords,
  type TappedTimeVerdict,
} from '@/lib/booking/tapped-time';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

export type TappedTimeProps = {
  /** HH:mm */
  time: string;
  /** Who it was tapped for, or null for "Any available". */
  person: string | null;
  service: string;
  verdict: Exclude<TappedTimeVerdict, { kind: 'free' }>;
  /** Asks the server what is in the way. Omitted when there is nobody in particular to ask about. */
  explain?: () => Promise<SlotCheckAnswer>;
  /** Books it over what is in the way. Omitted for "Any available". */
  onBookAnyway?: () => void;
  busy?: boolean;
  error?: string | null;
};

/**
 * The time staff tapped cannot be chosen: which time, why, and how to book it all the same (UX audit
 * AD-7). It used to go missing from the list without a word.
 */
export function TappedTimeNotice({
  time,
  person,
  service,
  verdict,
  explain,
  onBookAnyway,
  busy = false,
  error = null,
}: TappedTimeProps) {
  const { colors } = useTheme();
  const words = verdictWords(verdict, { time, person, service });
  const [answer, setAnswer] = useState<SlotCheckAnswer | null>(null);
  const asks = verdict.kind === 'taken' && Boolean(explain);
  useEffect(() => {
    if (!asks || !explain) return;
    let current = true;
    explain()
      .then((next) => {
        if (current) setAnswer(next);
      })
      // The reason is a kindness: without it the title still says the time is not free.
      .catch(() => {});
    return () => {
      current = false;
    };
    // `explain` is a new function each render; the question changes with the time and the person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asks, time, person, service]);

  const refused = asks && answer && !answer.ok ? answer.error : null;
  const reasons = !asks
    ? words.reason
      ? [words.reason]
      : []
    : refused
      ? [refused]
      : answer?.ok
        ? answer.warnings.length > 0
          ? [...new Set(answer.warnings.map((w) => plainWarning(w, person, service)))]
          : [NOT_A_START_TIME]
        : [];

  return (
    <View
      testID="tapped-time-notice"
      accessibilityLiveRegion="polite"
      style={[styles.box, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      <Text variant="label">{words.title}</Text>
      {reasons.map((reason) => (
        <Text key={reason} variant="bodySmall" tone="secondary">
          {reason}
        </Text>
      ))}
      {!person && verdict.kind === 'taken' ? (
        <Text variant="bodySmall" tone="secondary">
          Choose another time, or go back and choose a person to book it anyway.
        </Text>
      ) : null}
      {error ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {/* Something even an override cannot lift (the server refused it outright) has no button. */}
      {onBookAnyway && !refused ? (
        <Button
          label={`Book ${formatBookingTime(time)} anyway`}
          variant="secondary"
          size="sm"
          loading={busy}
          onPress={onBookAnyway}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  action: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
  },
});
