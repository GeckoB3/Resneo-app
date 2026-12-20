import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { DatePickerField } from '@/components/ui/DatePickerField';
import { LoadingState } from '@/components/ui/LoadingState';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { addDaysToDateStr, formatDayHeading, formatShortDayLabel } from '@/lib/dates/venue-dates';
import {
  useRescheduleBooking,
  useRescheduleOptions,
  type CustomerBookingDetail,
} from '@/lib/queries/useCustomerBookings';
import { useRescheduleSlots } from '@/lib/queries/useRescheduleSlots';
import { ApiError } from '@/lib/api/client';
import { todayInZone } from '@/lib/retail/report-dates';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';

type Props = {
  booking: CustomerBookingDetail;
  visible: boolean;
  onClose: () => void;
};


/**
 * Move a booking to another time.
 *
 * **Only for appointments, and the server decides that, not this file.**
 * `reschedule-options` returns `can_reschedule` and, when the answer is no, the
 * sentence to show. Events stay cancel-and-rebook, classes move by a different
 * mechanism, and a venue can turn self-service changes off entirely. Working
 * any of that out here would be a second copy of rules that already exist and
 * can already change without us.
 *
 * The slots come from the PUBLIC availability endpoint, because availability is
 * a property of the venue rather than of the caller and no `/api/v1/me/*` route
 * offers any.
 */
function noonOf(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
}

export function RescheduleSheet({ booking, visible, onClose }: Props) {
  const toast = useToast();
  const options = useRescheduleOptions(booking.booking_id, visible);
  const [date, setDate] = useState<string>(booking.booking_date);
  const [chosen, setChosen] = useState<string | null>(null);

  // Today on the business's clock, not the UTC date (20 Dec 2026): `reschedule-options` names its zone.
  const today = todayInZone(options.data?.venue.timezone || 'Europe/London');
  const pickDate = (next: string) => {
    if (next < today) return;
    setDate(next);
    // A time chosen on one day means nothing on another.
    setChosen(null);
  };

  const slots = useRescheduleSlots({
    venueId: booking.venue_id,
    date: visible ? date : null,
    serviceId: booking.appointment_service_id,
    practitionerId: booking.practitioner_id,
    excludeBookingId: booking.booking_id,
  });

  const reschedule = useRescheduleBooking(booking.booking_id);

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.body}>
        <Text variant="subheading">Change date or time</Text>

        {options.data && !options.data.can_reschedule ? (
          <Text variant="bodySmall" tone="secondary">
            {options.data.message ?? 'This booking cannot be changed here.'}
          </Text>
        ) : (
          <>
            <Text variant="bodySmall" tone="secondary">
              Currently {formatDayHeading(booking.booking_date)} at{' '}
              {booking.booking_time.slice(0, 5)}.
            </Text>

            {/*
              A date picker with previous and next day, as the visit change sheet has. The 14 chips
              this replaced could not reach a booking further away than that, whose own day was
              then not among them (20 Dec 2026).
            */}
            <DatePickerField value={date} onChange={pickDate} accessibilityLabel="Day" minimumDate={noonOf(today)} />
            <View style={styles.dayNav}>
              <Button
                label="Previous day"
                variant="secondary"
                size="sm"
                disabled={date <= today}
                onPress={() => pickDate(addDaysToDateStr(date, -1))}
                style={styles.flex1}
              />
              <Button
                label="Next day"
                variant="secondary"
                size="sm"
                onPress={() => pickDate(addDaysToDateStr(date, 1))}
                style={styles.flex1}
              />
            </View>

            {slots.isLoading ? (
              <LoadingState message="Finding free times…" />
            ) : slots.isError ? (
              <Text variant="bodySmall" tone="secondary">
                Could not load times for that day. Try another, or ring the business.
              </Text>
            ) : (slots.data ?? []).length === 0 ? (
              <Text variant="bodySmall" tone="secondary">
                Nothing free that day. Try another date.
              </Text>
            ) : (
              <View style={styles.slotWrap}>
                {(slots.data ?? []).map((slot) => (
                  <Chip
                    key={slot.start_time}
                    label={slot.start_time}
                    selected={chosen === slot.start_time}
                    onPress={() => setChosen(slot.start_time)}
                  />
                ))}
              </View>
            )}

            <Button
              label={chosen ? `Move to ${formatShortDayLabel(date)} at ${chosen}` : 'Choose a time'}
              disabled={!chosen}
              loading={reschedule.isPending}
              onPress={() => {
                if (!chosen) return;
                reschedule.mutate(
                  {
                    booking_date: date,
                    booking_time: chosen,
                    // Sent by name, as `reschedule-options` reports them. The
                    // service is what the venue prices and staffs the slot on,
                    // so a move that dropped it would be a different booking.
                    ...(booking.appointment_service_id
                      ? { appointment_service_id: booking.appointment_service_id }
                      : {}),
                    ...(booking.practitioner_id
                      ? { practitioner_id: booking.practitioner_id }
                      : {}),
                  },
                  {
                    onSuccess: () => {
                      toast.success('Your booking has been moved.');
                      onClose();
                    },
                    onError: (error) => {
                      // A refused move says why (409); a dropped connection is not "not available".
                      toast.error(
                        error instanceof ApiError
                          ? error.message
                          : 'Could not move your booking. Please check your connection and try again.',
                      );
                    },
                  },
                );
              }}
            />
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.base, padding: spacing.base },
  dayNav: { flexDirection: 'row', gap: spacing.sm },
  flex1: { flex: 1 },
  slotWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
