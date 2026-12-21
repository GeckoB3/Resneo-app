import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { servicesCountLabel } from '@/lib/booking/customer-visit-list';
import { formatShortDayLabel } from '@/lib/dates/venue-dates';
import { venueNameFor, type CustomerHome } from '@/lib/queries/useCustomerHome';
import { minTouchTarget, spacing } from '@/theme/index';

type Props = { home: CustomerHome };

/**
 * The bookings after the next one.
 *
 * A LIST rather than a count, which is a lesson the web already learned: it
 * used to say "you have 4 upcoming bookings" and link away, so a customer with
 * four appointments that week learned only the number. These rows cost nothing
 * extra, because the aggregate already carries them.
 */
export function UpcomingList({ home }: Props) {
  const router = useRouter();
  if (home.upcoming_after_next.length === 0) return null;

  return (
    <Card>
      <Text variant="overline" tone="secondary">
        ALSO COMING UP
      </Text>
      {home.upcoming_after_next.map((booking) => (
        // Opens the booking, as the next one's card does (20 Dec 2026: these rows did nothing).
        <Pressable
          key={booking.id}
          accessibilityRole="button"
          accessibilityHint="Opens the booking"
          onPress={() => router.push(`/booking/${booking.id}`)}
          style={styles.row}>
          <Text variant="body" style={styles.when}>
            {formatShortDayLabel(booking.booking_date)}
          </Text>
          <Text variant="body" tone="secondary" style={styles.venue}>
            {venueNameFor(home, booking.venue_id)}
            {/* One line per visit, already deduped on the server (G4); say how many services. */}
            {booking.visit_key && (booking.visit_service_count ?? 1) > 1
              ? ` · ${servicesCountLabel(booking.visit_service_count ?? 1)}`
              : ''}
          </Text>
          <Text variant="bodySmall" tone="secondary">
            {booking.booking_time.slice(0, 5)}
          </Text>
        </Pressable>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTouchTarget,
    gap: spacing.sm,
  },
  when: { minWidth: 64 },
  venue: { flex: 1 },
});
