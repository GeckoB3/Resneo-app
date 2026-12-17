/**
 * "Card requests on staff bookings" in Booking Settings, Payments at your business (web
 * StaffCardRequestSection parity, 17 Dec 2026): whether "Send a card request" starts on or off when
 * the team books a service that needs a card hold for a client with no card saved. Saved as the
 * venue flag `staff_card_request_off`; staff can still change it on each booking.
 */
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { useUpdateFeatureFlags } from '@/lib/queries/useVenueSettings';
import { useToast } from '@/providers/ToastProvider';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

export const STAFF_CARD_REQUEST_COPY = {
  title: 'Card requests on staff bookings',
  description:
    'When your team books a service that needs a card for a client with no card saved, the booking form shows Send a card request. Left on, the client is sent a text or email asking them to add their card, with reminders before the appointment.',
  switchLabel: 'Start with "Send a card request" switched on',
  onLine: 'It starts switched on. Turn this off if your team usually books clients in while they are with you, so they are not sent a card request.',
  offLine:
    'It starts switched off, so no card is asked for unless your team turns it on for a booking. If the client is with you, tap Add card now to save their card instead.',
  everyBooking: 'Your team can still change it on each booking, on the web and in the app.',
  savedOn: 'Card requests now start switched on.',
  savedOff: 'Card requests now start switched off.',
  saveFailed: 'That could not be saved. Try again.',
} as const;

export function StaffCardRequestCard() {
  const { colors } = useTheme();
  const toast = useToast();
  const { featureFlags } = useVenueContext();
  const update = useUpdateFeatureFlags();
  /** Optimistic position while saving; null follows the venue's flags. */
  const [optimisticOff, setOptimisticOff] = useState<boolean | null>(null);
  const off = optimisticOff ?? featureFlags?.resolved?.staff_card_request_off === true;

  async function toggle(on: boolean) {
    setOptimisticOff(!on);
    try {
      await update.mutateAsync({ staff_card_request_off: !on });
      toast.success(on ? STAFF_CARD_REQUEST_COPY.savedOn : STAFF_CARD_REQUEST_COPY.savedOff);
    } catch (e) {
      setOptimisticOff(null);
      toast.error(e instanceof ApiError ? e.message : STAFF_CARD_REQUEST_COPY.saveFailed);
    }
  }

  return (
    <Card padded={false}>
      <View style={styles.head}>
        <Text variant="label">{STAFF_CARD_REQUEST_COPY.title}</Text>
        <Text variant="caption" tone="muted">
          {STAFF_CARD_REQUEST_COPY.description}
        </Text>
      </View>
      <View style={styles.row}>
        <View style={styles.label}>
          <Text variant="bodyMedium">{STAFF_CARD_REQUEST_COPY.switchLabel}</Text>
        </View>
        <Switch
          value={!off}
          onValueChange={(v) => void toggle(v)}
          disabled={update.isPending}
          accessibilityLabel={STAFF_CARD_REQUEST_COPY.switchLabel}
          trackColor={{ true: colors.brand }}
          testID="staff-card-request-switch"
        />
      </View>
      <View style={styles.foot}>
        <Text variant="caption" tone="muted">
          {off ? STAFF_CARD_REQUEST_COPY.offLine : STAFF_CARD_REQUEST_COPY.onLine} {STAFF_CARD_REQUEST_COPY.everyBooking}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  label: { flex: 1 },
  foot: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
});
