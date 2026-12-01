import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** One booking still to come, as GET /api/venue/delete-request lists it (web X-F16). */
export interface ClosureBookingPreview {
  id: string;
  booking_date: string;
  booking_time: string | null;
  client_name: string;
  service_name: string | null;
}

/** The bookings still to come when a business is closing (web `UpcomingClosureBookings`). */
export interface UpcomingClosureBookings {
  count: number;
  /** Too many to read in full: the count is at least this. */
  more: boolean;
  first: ClosureBookingPreview[];
}

function utcDate(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}

/** "Sat 12 Dec" */
function shortDate(ymd: string): string {
  const d = utcDate(ymd);
  return d
    ? d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '')
    : ymd;
}

/** "8 December 2026" */
function longDate(ymd: string): string {
  const d = utcDate(ymd);
  return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ymd;
}

export function upcomingBookingsHeading(count: number, more: boolean): string {
  if (more) return `You have more than ${count} upcoming bookings`;
  return count === 1 ? 'You have 1 upcoming booking' : `You have ${count} upcoming bookings`;
}

/**
 * QA-8 X-F16, app parity with the web's Close business section: the bookings still to come, the
 * request to cancel the ones the business won't be open for, and what happens to any left when it
 * closes. Nothing when none are to come.
 */
export function UpcomingClosureBookingsNotice({
  upcoming,
  closingDate,
}: {
  upcoming: UpcomingClosureBookings | null | undefined;
  closingDate: string | null;
}) {
  const { colors } = useTheme();
  if (!upcoming || upcoming.count <= 0) return null;
  const hidden = upcoming.count - upcoming.first.length;
  return (
    <View
      accessibilityRole="summary"
      style={[styles.box, { backgroundColor: colors.warningSurface, borderColor: colors.border }]}>
      <Text variant="label">{upcomingBookingsHeading(upcoming.count, upcoming.more)}</Text>
      <Text variant="bodySmall">
        {closingDate
          ? `Before ${longDate(closingDate)}, please cancel the bookings you won't be open for, so your clients hear it from you first.`
          : "Closing doesn't cancel them for you straight away. Before your closing date, please cancel the bookings you won't be open for, so your clients hear it from you first."}
      </Text>
      {upcoming.first.map((b) => (
        <Text key={b.id} variant="bodySmall">
          {[`${shortDate(b.booking_date)}${b.booking_time ? `, ${b.booking_time}` : ''}`, b.client_name, b.service_name]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ))}
      {hidden > 0 || upcoming.more ? (
        <Text variant="bodySmall">
          {upcoming.more ? 'And more.' : hidden === 1 ? 'And 1 more.' : `And ${hidden} more.`}
        </Text>
      ) : null}
      <Text variant="bodySmall">
        When your business closes, ResNeo cancels any booking still left. Each client gets the usual
        cancellation email, and deposits or prepayments they paid online are refunded to them. A deposit
        paid in cash is yours to give back.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs, padding: spacing.sm, borderRadius: radius.sm, borderWidth: 1 },
});
