/**
 * "Who cancelled?" on a staff cancel inside the cancellation notice (web R1125-F4, owner 1 Dec
 * 2026). At the moment of the cancel the app asks the server whether any of the bookings being
 * cancelled would keep a card hold for a late-cancellation fee, or a deposit paid online
 * (`POST /api/venue/bookings/cancel-question`); when the call fails, the booking detail's
 * `cancel_asks_who` decides. When it asks, "The client" keeps the fee chargeable and "We did"
 * releases the card and refunds a deposit paid online in full; the answer rides on the cancel as
 * `cancelled_by`. Each answer is its own button, so the answer is the confirmation.
 */
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { ANALYTICS_EVENTS, track } from '@/lib/analytics';
import {
  cancelQuestionBookingIds,
  WHO_CANCELLED_BACK_LABEL,
  WHO_CANCELLED_BUSINESS_LABEL,
  WHO_CANCELLED_CLIENT_LABEL,
  WHO_CANCELLED_MESSAGE,
  WHO_CANCELLED_TITLE,
  type CancelledBy,
  type CancelScope,
} from '@/lib/booking/cancel-scope';
import { hapticWarning } from '@/lib/haptics';
import { useCancelAsksWho } from '@/lib/queries/useCancelQuestion';
import { spacing } from '@/theme/index';
import type { BookingStatus } from '@/types/booking-detail';

type OnStatusChange = (
  status: BookingStatus,
  options?: { cancelScope?: CancelScope; cancelledBy?: CancelledBy },
) => void;

/**
 * The cancel, asking "Who cancelled?" first when the server says so. `visitRows` are the visit's
 * services with this business (null for a booking that is not a visit): a whole-visit cancel asks
 * about every live one.
 */
export function useCancelWithWhoQuestion(input: {
  bookingId: string;
  cancelAsksWhoFallback: boolean;
  /** The booking detail's words, used when the question route sent none. */
  messageFallback?: string | null;
  visitRows: readonly { id: string; status?: string | null }[] | null;
  onStatusChange: OnStatusChange;
}) {
  const [asking, setAsking] = useState<{ scope: CancelScope | null; message: string } | null>(null);
  const cancelAsksWho = useCancelAsksWho();
  const checkInFlight = useRef(false);

  const sendCancel = async (scope: CancelScope | null) => {
    if (checkInFlight.current) return;
    checkInFlight.current = true;
    let answer: Awaited<ReturnType<typeof cancelAsksWho>>;
    try {
      answer = await cancelAsksWho(cancelQuestionBookingIds(input.bookingId, scope, input.visitRows));
    } finally {
      checkInFlight.current = false;
    }
    if (answer ? answer.asks : input.cancelAsksWhoFallback) {
      hapticWarning();
      setAsking({ scope, message: answer?.message ?? input.messageFallback ?? WHO_CANCELLED_MESSAGE });
      return;
    }
    track(ANALYTICS_EVENTS.bookingStatusChanged, { to: 'Cancelled' });
    // The calls are as before this question existed (hosts and tests read their exact shape).
    if (scope === null) input.onStatusChange('Cancelled');
    else input.onStatusChange('Cancelled', scope === 'service' ? { cancelScope: 'service' } : undefined);
  };

  const choose = (cancelledBy: CancelledBy) => {
    const scope = asking?.scope ?? null;
    setAsking(null);
    track(ANALYTICS_EVENTS.bookingStatusChanged, { to: 'Cancelled' });
    input.onStatusChange('Cancelled', {
      ...(scope === 'service' ? { cancelScope: 'service' as const } : {}),
      cancelledBy,
    });
  };

  return { asking: asking !== null, message: asking?.message ?? WHO_CANCELLED_MESSAGE, sendCancel, choose, dismiss: () => setAsking(null) };
}

/** The question, inline under the booking's actions like the visit's scope choice. */
export function WhoCancelledChoice({
  message,
  loading,
  onChoose,
  onBack,
}: {
  /** The server's words for what applies. */
  message: string;
  loading?: boolean;
  onChoose: (cancelledBy: CancelledBy) => void;
  onBack: () => void;
}) {
  return (
    <View style={styles.choice} testID="cancel-who-choice">
      <Text variant="label">{WHO_CANCELLED_TITLE}</Text>
      <Text variant="bodySmall">{message}</Text>
      <View style={styles.grid}>
        <View style={styles.cell}>
          <Button
            label={WHO_CANCELLED_CLIENT_LABEL}
            variant="danger"
            size="sm"
            fullWidth
            loading={loading}
            onPress={() => onChoose('client')}
          />
        </View>
        <View style={styles.cell}>
          <Button
            label={WHO_CANCELLED_BUSINESS_LABEL}
            variant="danger"
            size="sm"
            fullWidth
            loading={loading}
            onPress={() => onChoose('business')}
          />
        </View>
      </View>
      <Button label={WHO_CANCELLED_BACK_LABEL} variant="ghost" size="sm" fullWidth onPress={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  choice: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  cell: {
    flexBasis: '47%',
    flexGrow: 1,
  },
});
