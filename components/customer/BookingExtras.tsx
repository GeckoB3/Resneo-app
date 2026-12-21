import { useQueryClient } from '@tanstack/react-query';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { paymentPurposeLabel, paymentStatusLabel } from '@/lib/customer/payment-labels';
import { formatPence } from '@/lib/format';
import { queryKeys } from '@/lib/queries/keys';
import { useCustomerPayments } from '@/lib/queries/useCustomerAccount';
import type { CustomerBookingDetail } from '@/lib/queries/useCustomerBookings';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';

/**
 * The parts of a booking the web's booking page showed and this app did not (portal review, 20 Dec
 * 2026). The server already sent every one of them on the shared booking detail.
 */
export function BookingExtras({ booking }: { booking: CustomerBookingDetail }) {
  return (
    <>
      <PayDepositCard booking={booking} />
      <BeforeYourVisitCard text={booking.pre_appointment_instructions} />
      <CancelledByLine booking={booking} />
      <AddToCalendarCard booking={booking} />
      <BookingPaymentsCard bookingId={booking.booking_id} />
    </>
  );
}

/** A deposit still owed online, with the way to pay it. */
export function PayDepositCard({ booking }: { booking: CustomerBookingDetail }) {
  const queryClient = useQueryClient();
  const link = booking.deposit_payment_link;
  if (!link || booking.deposit_due_pence == null) return null;
  // The booking is read again when the pay page closes, so a deposit just paid stops being asked for.
  const pay = async () => {
    await WebBrowser.openBrowserAsync(link);
    await queryClient.invalidateQueries({ queryKey: queryKeys.customer.all() });
  };
  return (
    <Card>
      <Text variant="body">
        A deposit of {formatPence(booking.deposit_due_pence, booking.venue_currency ?? 'GBP')}{' '}
        {booking.status === 'Pending' ? 'is due to confirm this booking.' : 'is still due for this booking.'}
      </Text>
      <Button label="Pay deposit" onPress={() => void pay()} style={styles.gap} />
    </Card>
  );
}

/** The business's notes for the service, such as patch-test or preparation advice. */
function BeforeYourVisitCard({ text }: { text: string | null | undefined }) {
  const trimmed = text?.trim();
  if (!trimmed) return null;
  return (
    <Card>
      <Text variant="overline" tone="secondary" accessibilityRole="header">
        BEFORE YOUR VISIT
      </Text>
      <Text variant="body" style={styles.gap}>
        {trimmed}
      </Text>
    </Card>
  );
}

function CancelledByLine({ booking }: { booking: CustomerBookingDetail }) {
  if (booking.status !== 'Cancelled' || !booking.cancelled_by) return null;
  return (
    <Text variant="bodySmall" tone="secondary">
      {booking.cancelled_by === 'venue'
        ? `${booking.venue_name ?? 'The business'} cancelled this booking.`
        : 'You cancelled this booking.'}
    </Text>
  );
}

function AddToCalendarCard({ booking }: { booking: CustomerBookingDetail }) {
  const toast = useToast();
  const google = booking.calendar?.google_url ?? null;
  const ics = booking.calendar?.ics ?? null;
  if (booking.status === 'Cancelled' || (!google && !ics)) return null;

  async function shareIcs() {
    try {
      if (!ics || !(await Sharing.isAvailableAsync())) throw new Error('unavailable');
      const uri = `${FileSystem.cacheDirectory}booking-${booking.booking_id}.ics`;
      await FileSystem.writeAsStringAsync(uri, ics);
      await Sharing.shareAsync(uri, { mimeType: 'text/calendar', UTI: 'public.calendar-event' });
    } catch {
      toast.error('Could not open your calendar. Please try again.');
    }
  }

  return (
    <Card>
      <Text variant="overline" tone="secondary" accessibilityRole="header">
        ADD TO CALENDAR
      </Text>
      <View style={styles.row}>
        {google ? (
          <Button
            label="Google Calendar"
            variant="secondary"
            size="sm"
            onPress={() => void WebBrowser.openBrowserAsync(google)}
          />
        ) : null}
        {ics ? <Button label="Other calendar" variant="secondary" size="sm" onPress={() => void shareIcs()} /> : null}
      </View>
    </Card>
  );
}

/** What has been paid for this booking, as the web's booking page lists it. */
function BookingPaymentsCard({ bookingId }: { bookingId: string }) {
  const { data } = useCustomerPayments(bookingId);
  const payments = data?.payments ?? [];
  if (payments.length === 0) return null;
  return (
    <Card>
      <Text variant="overline" tone="secondary" accessibilityRole="header">
        PAYMENTS FOR THIS BOOKING
      </Text>
      {payments.map((p) => {
        const status = paymentStatusLabel(p.status);
        const purpose = paymentPurposeLabel(p.purpose);
        return (
          <View key={p.id} style={styles.payment}>
            <Text variant="body">{purpose ?? 'Payment'}</Text>
            <Text variant="body">
              {formatPence(p.amount_pence, p.currency ?? 'GBP')}
              {status ? ` · ${status}` : ''}
            </Text>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  payment: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm, gap: spacing.sm },
});
