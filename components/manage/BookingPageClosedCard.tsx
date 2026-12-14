import { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import {
  BOOKING_PAGE_CLOSED_CONFIRM_LABEL,
  BOOKING_PAGE_CLOSED_CONFIRM_MESSAGE,
  BOOKING_PAGE_CLOSED_CONFIRM_TITLE,
  BOOKING_PAGE_CLOSED_IN_COLLECTIVE_MESSAGE,
  BOOKING_PAGE_CLOSED_SAVED_OFF,
  BOOKING_PAGE_CLOSED_SAVED_ON,
  BOOKING_PAGE_CLOSED_SELF_RESCHEDULE_OFF,
  BOOKING_PAGE_CLOSED_SETTING_ALSO,
  BOOKING_PAGE_CLOSED_SETTING_DESCRIPTION,
  BOOKING_PAGE_CLOSED_SETTING_LABEL,
  BOOKING_PAGE_CLOSED_SETTING_TITLE,
} from '@/lib/booking/booking-page-closed-copy';
import { hapticSuccess, hapticTap, hapticWarning } from '@/lib/haptics';
import { useUpdateVenue } from '@/lib/queries/useVenueSettings';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

type Props = {
  /** `venues.booking_page_closed` as GET /api/venue served it. */
  closed: boolean;
  /** The business is live in a collective, whose shared page it books through: it cannot close. */
  inLiveCollective: boolean;
  /** Client self-reschedule is on, so clients can move a booking from their link, not only cancel. */
  selfRescheduleOn: boolean;
};

/**
 * Booking settings: "Close your booking page" (web Settings, Booking settings,
 * `BookingPageClosedSection`). Saves at once, with a question before closing, as the web does. The
 * words are the web's, copied by its `npm run copy:shared`.
 */
export function BookingPageClosedCard({ closed, inLiveCollective, selfRescheduleOn }: Props) {
  const { colors } = useTheme();
  const toast = useToast();
  const update = useUpdateVenue();
  const [value, setValue] = useState(closed);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Follows the server's value after a refetch (another device, or a refused save).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(closed);
  }, [closed]);

  // Closing is not offered while live in a collective; opening a closed page always is.
  const readOnly = inLiveCollective && !value;

  async function save(next: boolean) {
    setValue(next);
    setError(null);
    try {
      await update.mutateAsync({ booking_page_closed: next });
      hapticSuccess();
      toast.success(next ? BOOKING_PAGE_CLOSED_SAVED_ON : BOOKING_PAGE_CLOSED_SAVED_OFF);
    } catch (e) {
      hapticWarning();
      setValue(!next);
      const message = e instanceof ApiError ? e.message : 'Could not save your booking page setting.';
      setError(message);
      toast.error(message);
    }
  }

  function onValueChange(next: boolean) {
    if (readOnly || update.isPending) return;
    hapticTap();
    if (next) {
      setAsking(true);
      return;
    }
    void save(false);
  }

  return (
    <Card>
      <Text variant="label">{BOOKING_PAGE_CLOSED_SETTING_TITLE}</Text>
      <Text variant="caption" tone="muted" style={styles.caption}>
        {BOOKING_PAGE_CLOSED_SETTING_DESCRIPTION}
      </Text>
      <View style={styles.row}>
        <View style={styles.rowText}>
          <Text variant="bodyMedium">{BOOKING_PAGE_CLOSED_SETTING_LABEL}</Text>
        </View>
        <Switch
          value={value}
          onValueChange={onValueChange}
          disabled={readOnly || update.isPending}
          accessibilityLabel={BOOKING_PAGE_CLOSED_SETTING_TITLE}
          trackColor={{ true: colors.brand }}
        />
      </View>
      <Text variant="caption" tone="muted">
        {BOOKING_PAGE_CLOSED_SETTING_ALSO}
      </Text>
      {value && !selfRescheduleOn ? (
        <Text variant="bodySmall" tone="secondary" style={styles.note}>
          {BOOKING_PAGE_CLOSED_SELF_RESCHEDULE_OFF}
        </Text>
      ) : null}
      {readOnly ? (
        <Text variant="bodySmall" tone="secondary" style={styles.note}>
          {BOOKING_PAGE_CLOSED_IN_COLLECTIVE_MESSAGE}
        </Text>
      ) : null}
      {error ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert" style={styles.note}>
          {error}
        </Text>
      ) : null}
      <ConfirmSheet
        visible={asking}
        title={BOOKING_PAGE_CLOSED_CONFIRM_TITLE}
        message={BOOKING_PAGE_CLOSED_CONFIRM_MESSAGE}
        confirmLabel={BOOKING_PAGE_CLOSED_CONFIRM_LABEL}
        cancelLabel="Cancel"
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void save(true);
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  caption: { marginTop: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
    paddingVertical: spacing.sm,
    minHeight: 44,
    marginTop: spacing.xs,
  },
  rowText: { flex: 1, minWidth: 0 },
  note: { marginTop: spacing.sm },
});
