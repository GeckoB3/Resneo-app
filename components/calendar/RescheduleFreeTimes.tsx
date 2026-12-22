import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { dedupeSlotsByStartTime, groupSlotsByPeriod } from '@/components/booking-wizard/TimeSlotStep';
import { timeToMinutes } from '@/components/calendar/grid-layout';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { useIsOffline } from '@/lib/network/useIsOffline';
import { useAppointmentAvailability } from '@/lib/queries/useAppointmentAvailability';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** What the free times are asked for: this booking's service, with this person, less its own time. */
export interface RescheduleFreeTimesFor {
  serviceId: string;
  practitionerId: string;
  variantId: string | null;
  /** A partner's booking asks the partner's diary. */
  ownerVenueId: string | null;
}

/** The length is asked for once the stepper settles, not at every minute it passes. */
const LENGTH_SETTLE_MS = 400;

/**
 * Free times on the chosen day, to tap (UX audit AD-5). Any other time can still be set on the
 * Start field: staff may book over a break or outside hours, and the server has the last word.
 */
export function RescheduleFreeTimes({
  bookingId,
  visitBookingIds,
  freeTimes,
  date,
  durationMinutes,
  minutes,
  current,
  onPick,
}: {
  bookingId: string;
  /** Every service of the visit being moved together: none of them is in the visit's own way. */
  visitBookingIds: string[];
  freeTimes: RescheduleFreeTimesFor;
  date: string;
  durationMinutes: number;
  /** The start chosen so far, in minutes from midnight. */
  minutes: number;
  /** Where the booking is now. */
  current: { date: string; time: string };
  onPick: (minutes: number) => void;
}) {
  const { colors } = useTheme();
  const offline = useIsOffline();
  const [settledLength, setSettledLength] = useState(durationMinutes);
  useEffect(() => {
    const timer = setTimeout(() => setSettledLength(durationMinutes), LENGTH_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [durationMinutes]);

  const availability = useAppointmentAvailability({
    date,
    serviceId: freeTimes.serviceId,
    practitionerId: freeTimes.practitionerId,
    variantId: freeTimes.variantId,
    ownerVenueId: freeTimes.ownerVenueId,
    durationMinutes: settledLength,
    excludeBookingId: bookingId,
    excludeBookingIds: visitBookingIds,
  });
  const periods = useMemo(() => {
    const person = availability.data?.practitioners.find((p) => p.id === freeTimes.practitionerId);
    return groupSlotsByPeriod(
      dedupeSlotsByStartTime(
        (person?.slots ?? []).filter((s) => !s.service_id || s.service_id === freeTimes.serviceId),
      ),
    );
  }, [availability.data, freeTimes.practitionerId, freeTimes.serviceId]);

  return (
    <View style={styles.block} testID="reschedule-free-times">
      <Text variant="label" tone="secondary">
        Free times
      </Text>
      {(offline || availability.isPaused) && !availability.data ? (
        // The question waits for a connection: "No free times" would be a guess.
        <Text variant="caption" tone="muted">
          You seem to be offline. Free times will show here once you’re back online.
        </Text>
      ) : availability.isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={colors.brand} />
          <Text variant="caption" tone="muted">
            Finding free times…
          </Text>
        </View>
      ) : availability.isError ? (
        <View style={styles.loading} accessibilityRole="alert">
          <Text variant="caption" tone="danger" style={styles.grow}>
            We could not load the free times. You can still set a start time above.
          </Text>
          <Button label="Try again" variant="secondary" size="sm" onPress={() => void availability.refetch()} />
        </View>
      ) : periods.length === 0 ? (
        <Text variant="caption" tone="muted">
          {`${availability.data?.unavailable_reason ?? 'No free times on this day.'} Pick another date, or set a start time above.`}
        </Text>
      ) : (
        periods.map((period) => (
          <View key={period.title} style={styles.period}>
            <Text variant="caption" tone="muted">
              {period.title}
            </Text>
            <View style={styles.chips}>
              {period.slots.map((slot) => {
                const start = slot.start_time.slice(0, 5);
                const isNow = date === current.date && start === current.time.slice(0, 5);
                return (
                  <Chip
                    key={slot.start_time}
                    label={isNow ? `${start} · now` : start}
                    selected={timeToMinutes(start) === minutes}
                    onPress={() => onPick(timeToMinutes(start))}
                  />
                );
              })}
            </View>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  period: { gap: spacing.xs },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
