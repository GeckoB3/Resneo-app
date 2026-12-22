import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { useDaySlots, type DayTimesRequest } from '@/components/booking-wizard/useDaySlots';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingState } from '@/components/ui/LoadingState';
import { formatBookingTime } from '@/lib/booking/booking-format';
import { tappedTimeVerdict } from '@/lib/booking/tapped-time';
import { spacing } from '@/theme/index';
import type { AppointmentSlot } from '@/types/appointment-availability';

type SlotCheckStepProps = {
  /** HH:mm */
  time: string;
  onFree: (slot: AppointmentSlot) => void;
  /** Not one of the day's times, or staff would rather choose: the time step says why. */
  onChooseTime: () => void;
};

/**
 * The day, time and person are already known (a tapped slot, UX audit AD-2), so this is the moment
 * the date and time steps used to take: is it still free for the service now chosen? Nothing to
 * press when it is.
 */
export function SlotCheckStep({ time, onFree, onChooseTime, ...times }: SlotCheckStepProps & DayTimesRequest) {
  const { day, isLoaded, isWaiting, isFetching, isError, errorValue, retry } = useDaySlots(times);
  const answered = useRef(false);
  // A day read a moment ago is asked again before it is believed: this decides the booking's time.
  const settled = isLoaded && !isFetching && !isError;
  useEffect(() => {
    if (!settled || answered.current) return;
    answered.current = true;
    const verdict = tappedTimeVerdict(time, day);
    if (verdict.kind === 'free') onFree(verdict.slot);
    else onChooseTime();
  }, [settled, time, day, onFree, onChooseTime]);

  // With no connection the question waits, and is asked by itself once there is one.
  if (isWaiting) {
    return (
      <ErrorState
        title="You seem to be offline"
        message={`We’ll check ${formatBookingTime(time)} is free as soon as you’re back online.`}
      />
    );
  }
  if (isError && !isFetching) {
    return (
      <View style={styles.error}>
        <ErrorState
          message={errorValue instanceof Error ? errorValue.message : 'Could not check that time.'}
          onRetry={retry}
        />
        <Button label="Choose a time" variant="secondary" fullWidth onPress={onChooseTime} />
      </View>
    );
  }
  return <LoadingState message={`Checking ${formatBookingTime(time)} is free…`} />;
}

/** The same moment with "Override availability" ticked: what the time overrides, not whether it is free. */
export function OverrideCheckStep({ time, onCheck }: { time: string; onCheck: () => void }) {
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    onCheck();
  }, [onCheck]);
  return <LoadingState message={`Checking ${formatBookingTime(time)}…`} />;
}

const styles = StyleSheet.create({
  error: {
    flex: 1,
    gap: spacing.md,
  },
});
