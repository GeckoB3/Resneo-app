import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { TappedTimeNotice, type TappedTimeProps } from '@/components/booking-wizard/TappedTimeNotice';
import { useDaySlots, venueTodayDate, type DayTimesRequest } from '@/components/booking-wizard/useDaySlots';
import { WaitlistJoinSheet } from '@/components/waitlist/WaitlistJoinSheet';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Text } from '@/components/ui/Text';
import { pickSlotAtOrAfter } from '@/lib/booking/group-slot-availability';
import { formatBookingTime } from '@/lib/booking/booking-format';
import { tappedTimeVerdict, withoutOverrideHint } from '@/lib/booking/tapped-time';
import { formatDayHeading } from '@/lib/dates/venue-dates';
import { hapticSelect } from '@/lib/haptics';
import { minTouchTarget, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { AppointmentSlot } from '@/types/appointment-availability';

type TimeSlotStepProps = DayTimesRequest & {
  /** HH:mm from a calendar empty-slot tap — auto-selects the matching slot once. */
  preferredTime?: string | null;
  selectedSlot: AppointmentSlot | null;
  onSelectSlot: (slot: AppointmentSlot) => void;
  onContinue: () => void;
  /** Walk-in flow on today's date — show a "Start Now" button that starts the
   *  appointment at the current time (bypassing slot selection). */
  startNow?: boolean;
  /** Walk-in shortcut — books the appointment at the current time (no slot pick).
   *  Mirrors the date picker's button so both entry points behave identically. */
  onStartNow?: (todayIso: string) => void;
  /**
   * Preselect the first slot at or after this "HH:mm". Used to follow straight
   * on from the previous attendee with the same practitioner, so a group runs
   * back to back rather than leaving an accidental gap. Unlike `preferredTime`
   * this does NOT need an exact match.
   */
  earliestStart?: string | null;
  /** The time tapped on the calendar: said first, with its reason, when it cannot be chosen (AD-7). */
  tapped?: Omit<TappedTimeProps, 'verdict' | 'onBookAnyway' | 'busy' | 'error'> | null;
  /**
   * Books a time the list does not offer, by "Override availability" (a slot, or an "HH:mm" with the
   * person already chosen). Omitted where staff cannot: a group.
   */
  onBookAnyway?: (choice: AppointmentSlot | string) => void;
  /** Opens a typed time, for anything not listed. Omitted for "Any available". */
  onAnyTime?: () => void;
  bookAnywayBusy?: boolean;
  bookAnywayError?: string | null;
};

export { venueLocalTime, dedupeSlotsByStartTime } from '@/components/booking-wizard/useDaySlots';

const NO_SLOTS: AppointmentSlot[] = [];
/** The heading over today's times inside the notice the service asks for. */
export const SHORT_NOTICE_TITLE = 'Short notice';

export type SlotPeriod = { title: string; slots: AppointmentSlot[] };

/** Split slots into Morning (<12) / Afternoon (12–16) / Evening (17+) sections. */
export function groupSlotsByPeriod(slots: AppointmentSlot[]): SlotPeriod[] {
  const morning: AppointmentSlot[] = [];
  const afternoon: AppointmentSlot[] = [];
  const evening: AppointmentSlot[] = [];
  for (const slot of slots) {
    const hour = Number(slot.start_time.slice(0, 2));
    if (hour < 12) morning.push(slot);
    else if (hour < 17) afternoon.push(slot);
    else evening.push(slot);
  }
  return [
    { title: 'Morning', slots: morning },
    { title: 'Afternoon', slots: afternoon },
    { title: 'Evening', slots: evening },
  ].filter((period) => period.slots.length > 0);
}

/** Step — available appointment slots for the chosen service/variant/add-ons and date. */
export function TimeSlotStep({
  preferredTime,
  selectedSlot,
  onSelectSlot,
  onContinue,
  startNow = false,
  onStartNow,
  earliestStart = null,
  tapped = null,
  onBookAnyway,
  onAnyTime,
  bookAnywayBusy = false,
  bookAnywayError = null,
  ...times
}: TimeSlotStepProps) {
  const { colors } = useTheme();
  const { date, serviceId, practitionerId, venueId, timeZone = 'Europe/London' } = times;
  const {
    isAnyAvailable,
    visibleSlots,
    shortNoticeSlots: soonerSlots,
    day,
    isLoaded,
    isLoading,
    isWaiting,
    isFetching,
    isError,
    errorValue,
    unavailableReason,
    unavailableCount,
    retry,
  } = useDaySlots(times);
  const [waitlistOpen, setWaitlistOpen] = useState(false);

  // Times inside the notice the service asks for: clients are not offered them, staff can still book
  // one (AD-7). Only where they can be booked, which is by the override.
  const shortNoticeSlots = onBookAnyway ? soonerSlots : NO_SLOTS;
  const periods = useMemo<SlotPeriod[]>(
    () => [
      ...(shortNoticeSlots.length > 0 ? [{ title: SHORT_NOTICE_TITLE, slots: shortNoticeSlots }] : []),
      ...groupSlotsByPeriod(visibleSlots),
    ],
    [shortNoticeSlots, visibleSlots],
  );
  const isShortNotice =
    selectedSlot !== null &&
    shortNoticeSlots.some(
      (slot) => slot.start_time === selectedSlot.start_time && slot.practitioner_id === selectedSlot.practitioner_id,
    );
  // Said of the day the time was tapped on, once the day's times are known.
  const verdict = tapped && isLoaded ? tappedTimeVerdict(tapped.time, day) : null;

  // One-shot: when arriving from a calendar empty-slot tap, pre-select the
  // matching slot once availability loads (no-op if that time isn't free).
  const appliedPreferredTime = useRef(false);
  useEffect(() => {
    if (appliedPreferredTime.current || !preferredTime || selectedSlot) {
      return;
    }
    const match = visibleSlots.find((slot) => slot.start_time.slice(0, 5) === preferredTime);
    if (match) {
      appliedPreferredTime.current = true;
      onSelectSlot(match);
    }
  }, [visibleSlots, preferredTime, selectedSlot, onSelectSlot]);

  /**
   * One-shot: follow straight on from the previous attendee with the same
   * practitioner, so a group runs back to back instead of leaving a gap that
   * nobody intended. Unlike `preferredTime` this takes the first slot AT OR
   * AFTER the time, since the exact minute is rarely on the grid. Only ever
   * preselects — staff can pick anything else, and nothing is chosen when no
   * slot qualifies.
   */
  const appliedEarliestStart = useRef(false);
  useEffect(() => {
    if (appliedEarliestStart.current || !earliestStart || selectedSlot) return;
    const match = pickSlotAtOrAfter(visibleSlots, earliestStart);
    if (match) {
      appliedEarliestStart.current = true;
      onSelectSlot(match);
    }
  }, [visibleSlots, earliestStart, selectedSlot, onSelectSlot]);

  if (isLoading) {
    return <LoadingState message="Loading available times…" />;
  }

  if (isWaiting) {
    return (
      <ErrorState
        title="You seem to be offline"
        message="Times will show here as soon as you’re back online."
      />
    );
  }

  if (isError) {
    const message =
      errorValue instanceof Error ? errorValue.message : 'Could not load availability.';
    return <ErrorState message={message} onRetry={retry} />;
  }

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <View style={styles.titleText}>
          <Text variant="heading">Choose a time</Text>
          {/* The day picked on the step before, so the times never read as undated. */}
          <Text variant="bodySmall" tone="secondary">
            {formatDayHeading(date)}
          </Text>
        </View>
        {isFetching ? <ActivityIndicator color={colors.brand} /> : null}
      </View>

      {startNow ? (
        <Button
          label="Start Now"
          variant="primary"
          fullWidth
          onPress={() => onStartNow?.(venueTodayDate(timeZone))}
        />
      ) : null}

      {/* Some team members could not be checked (R20-5).
          Shown ABOVE both branches, because it changes what each one means: the
          empty state stops being "nobody is free" and the list stops being "these
          are all the times". A silently short list is the failure web's Stage 7
          fail-closed work exists to remove, and swallowing it here would put it
          straight back one layer up. */}
      {unavailableCount > 0 ? (
        <View style={[styles.partialNotice, { borderColor: colors.warning }]}>
          <Text variant="caption" color={colors.warning} style={styles.partialText}>
            {unavailableCount === 1
              ? "Couldn't check one team member, so some times may be missing."
              : `Couldn't check ${unavailableCount} team members, so some times may be missing.`}
          </Text>
          <Button label="Try again" variant="ghost" size="sm" onPress={retry} />
        </View>
      ) : null}

      {tapped && verdict && verdict.kind !== 'free' ? (
        <TappedTimeNotice
          {...tapped}
          verdict={verdict}
          onBookAnyway={onBookAnyway && !isAnyAvailable ? () => onBookAnyway(tapped.time) : undefined}
          busy={bookAnywayBusy}
          error={bookAnywayError}
        />
      ) : bookAnywayError ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
          {bookAnywayError}
        </Text>
      ) : null}

      {periods.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            title="No times available"
            message={
              // The server names the tick box on the first step; here the button below does it.
              (unavailableReason && onAnyTime ? withoutOverrideHint(unavailableReason) : unavailableReason) ??
              (onAnyTime
                ? 'There are no open times on this date. Pick another day, book a time anyway, or add the client to the waitlist.'
                : 'There are no open slots on this date. Pick another day, or add the client to the waitlist.')
            }
          />
          {onAnyTime ? (
            <Button label="Book a time anyway" variant="secondary" fullWidth onPress={onAnyTime} />
          ) : null}
          <Button
            label="Join waitlist for this date"
            variant="secondary"
            fullWidth
            onPress={() => setWaitlistOpen(true)}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.periods} showsVerticalScrollIndicator={false}>
          {periods.map((period) => (
            <View key={period.title} style={styles.period}>
              <Text variant="label" tone="secondary">
                {period.title}
              </Text>
              {period.title === SHORT_NOTICE_TITLE ? (
                <Text variant="caption" tone="muted">
                  Sooner than clients can book. You can still book these.
                </Text>
              ) : null}
              <View style={styles.grid}>
                {period.slots.map((slot) => {
                  const isSelected =
                    selectedSlot?.start_time === slot.start_time &&
                    selectedSlot.practitioner_id === slot.practitioner_id;
                  return (
                    <Pressable
                      key={`${slot.practitioner_id}-${slot.start_time}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => {
                        hapticSelect();
                        onSelectSlot(slot);
                      }}
                      style={({ pressed }) => [
                        styles.chip,
                        {
                          backgroundColor: isSelected ? colors.brand : colors.surface,
                          borderColor: isSelected ? colors.brand : colors.border,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}>
                      <Text variant="bodyMedium" color={isSelected ? colors.onBrand : colors.text}>
                        {formatBookingTime(slot.start_time)}
                      </Text>
                      {isAnyAvailable ? (
                        <Text
                          variant="caption"
                          color={isSelected ? colors.onBrand : colors.textMuted}
                          numberOfLines={1}>
                          {slot.practitioner_name}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </ScrollView>
      )}

      <Button
        label="Continue"
        fullWidth
        onPress={() => (isShortNotice && onBookAnyway ? onBookAnyway(selectedSlot) : onContinue())}
        disabled={!selectedSlot}
        loading={isShortNotice && bookAnywayBusy}
      />
      {onAnyTime && periods.length > 0 ? (
        <Button label="Book a time not listed" variant="ghost" size="sm" onPress={onAnyTime} />
      ) : null}

      <WaitlistJoinSheet
        open={waitlistOpen}
        onClose={() => setWaitlistOpen(false)}
        venueId={venueId}
        serviceId={serviceId}
        practitionerId={isAnyAvailable ? undefined : practitionerId}
        date={date}
      />
    </View>
  );
}

/**
 * Re-exported for back-compat: the add-to-waitlist sheet now lives in
 * `components/waitlist/WaitlistJoinSheet.tsx` (lifted so the Waitlist screen can
 * reuse it with service/date/practitioner pickers). It also gained an optional
 * preferred-time window + notes field.
 */
export { WaitlistJoinSheet } from '@/components/waitlist/WaitlistJoinSheet';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: spacing.lg,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  // Takes the room beside the spinner, so a long day ("Wednesday 23 September") wraps instead of being cut off.
  titleText: {
    flex: 1,
    minWidth: 0,
  },
  periods: {
    gap: spacing.lg,
    paddingBottom: spacing.base,
  },
  period: {
    gap: spacing.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    minHeight: minTouchTarget,
    minWidth: 88,
    borderWidth: 1,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  emptyWrap: {
    flex: 1,
    gap: spacing.md,
  },
  partialNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingLeft: spacing.md,
    paddingVertical: spacing.xs,
  },
  partialText: {
    flex: 1,
  },
});
