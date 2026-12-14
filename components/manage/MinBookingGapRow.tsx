/**
 * "Avoid short gaps" (web Docs/avoid-short-gaps-plan.md): the row in Booking settings' Optional
 * booking features, and in Manage collective, Settings. A five-way choice rather than a switch: Off,
 * or the shortest free time an online booking may leave beside another appointment. The words and
 * choices are the web's (`lib/booking/min-booking-gap.ts`, copied by its `npm run copy:shared`).
 *
 * Read-only (a collective member) shows the host's choice as text, as the web's disabled select does.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Segmented } from '@/components/ui/Segmented';
import { Text } from '@/components/ui/Text';
import {
  MIN_BOOKING_GAP_DESCRIPTION,
  MIN_BOOKING_GAP_OPTIONS,
  MIN_BOOKING_GAP_TITLE,
  minBookingGapLabel,
  minBookingGapShortLabel,
  type MinBookingGapMinutes,
} from '@/lib/booking/min-booking-gap';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

const OPTIONS = MIN_BOOKING_GAP_OPTIONS.map((minutes) => ({
  value: String(minutes),
  label: minBookingGapShortLabel(minutes),
}));

export function MinBookingGapRow({
  minutes,
  readOnly,
  saving,
  onChange,
  collectiveLine,
  seeAll,
  withTopBorder,
}: {
  minutes: number;
  readOnly: boolean;
  saving: boolean;
  onChange: (minutes: MinBookingGapMinutes) => void;
  /** In a live collective, under the description: who sets it, or that it is for every business. */
  collectiveLine?: string | null;
  /** The way to every collective setting. */
  seeAll?: ReactNode;
  withTopBorder?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      testID="min-booking-gap-row"
      style={[styles.row, withTopBorder && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border }]}
    >
      <View style={styles.head}>
        <View style={styles.text}>
          <Text variant="bodyMedium">{MIN_BOOKING_GAP_TITLE}</Text>
          <Text variant="caption" tone="muted">
            {MIN_BOOKING_GAP_DESCRIPTION}
          </Text>
          {collectiveLine ? (
            <Text variant="caption" tone="brand" style={styles.collectiveLine}>
              {collectiveLine}
            </Text>
          ) : null}
          {seeAll}
        </View>
        {readOnly ? (
          <Text variant="bodyMedium" accessibilityLabel={`${MIN_BOOKING_GAP_TITLE}: ${minBookingGapLabel(minutes)}`}>
            {minBookingGapLabel(minutes)}
          </Text>
        ) : null}
      </View>
      {readOnly ? null : (
        <View
          pointerEvents={saving ? 'none' : 'auto'}
          style={saving ? styles.saving : undefined}
          accessibilityLabel={MIN_BOOKING_GAP_TITLE}
        >
          <Segmented
            options={OPTIONS}
            value={String(minutes)}
            onChange={(value) => onChange(Number(value) as MinBookingGapMinutes)}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.base,
  },
  text: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  saving: {
    opacity: 0.5,
  },
  collectiveLine: {
    marginTop: 2,
  },
});
