import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { formatPence } from '@/lib/format';
import { useCustomerStoredValue, type CustomerVoucher } from '@/lib/queries/useCustomerStoredValue';
import { webOrigin } from '@/lib/web/web-origin';
import { spacing } from '@/theme/index';

/** Vouchers belong to UK venues for now, so their dates read in UK time, as on the web. */
function day(iso: string | null, lessASecond = false): string {
  const at = Date.parse(iso ?? '');
  if (!Number.isFinite(at)) return '';
  return new Date(lessASecond ? at - 1000 : at).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/London',
  });
}

/** The web's words for a voucher's state (its `AccountStoredValueCard`). */
export function voucherStatusLine(v: CustomerVoucher, currency: string): string {
  switch (v.status) {
    case 'scheduled':
      return `Sending on ${day(v.send_at)}`;
    case 'used_up':
      return 'Used up';
    case 'expired':
      // `expires_at` is the instant after the last good day.
      return `Ran out on ${day(v.expires_at, true)}`;
    case 'on_hold':
      return 'On hold';
    default:
      return `${formatPence(v.balance_pence, currency)} left`;
  }
}

/**
 * "Gift vouchers and credit" on Home, which the web account shows and the app did not (portal
 * review, 20 Dec 2026). Like the loyalty card, it shows only when there is something to show, so
 * a failed read says nothing false and Home never waits for it.
 */
export function StoredValueCard() {
  const { data } = useCustomerStoredValue();
  const venues = data?.venues ?? [];
  if (venues.length === 0) return null;

  return (
    <Card>
      <Text variant="overline" tone="secondary" accessibilityRole="header">
        GIFT VOUCHERS AND CREDIT
      </Text>
      {venues.map((venue) => (
        <View key={venue.venue_id} style={styles.venue}>
          <Text variant="bodyMedium">
            {venue.credit_pence > 0
              ? `${formatPence(venue.credit_pence, venue.currency)} credit at ${venue.venue_name}`
              : venue.venue_name}
          </Text>
          {venue.vouchers.map((v) => {
            const amount = `${formatPence(v.initial_pence, venue.currency)} gift voucher`;
            // Only a voucher page on our own site is ever opened.
            const path = v.view_path && /^\/v\/[A-Za-z0-9_-]+$/.test(v.view_path) ? v.view_path : null;
            return (
              <View key={v.id} style={styles.voucher}>
                <View style={styles.main}>
                  <Text variant="body">{v.recipient_name ? `${amount} for ${v.recipient_name}` : amount}</Text>
                  <Text variant="caption" tone="secondary">
                    {voucherStatusLine(v, venue.currency)}
                    {v.code_last4 ? ` · Ending ${v.code_last4}` : ''}
                  </Text>
                </View>
                {path ? (
                  <Button
                    label="View"
                    accessibilityLabel={`View ${amount}`}
                    variant="secondary"
                    size="sm"
                    onPress={() => void WebBrowser.openBrowserAsync(`${webOrigin()}${path}`)}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  venue: { marginTop: spacing.sm, gap: spacing.xs },
  voucher: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  main: { flex: 1, gap: 2 },
});
