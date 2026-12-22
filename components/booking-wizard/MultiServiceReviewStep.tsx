import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { addMinutesToTime, formatBookingTime, timeToMinutes } from '@/lib/booking/booking-format';
import { formatDayHeading } from '@/lib/dates/venue-dates';
import type { MultiServiceSegment } from '@/lib/booking/multi-service-chain';
import { chainTotalPence } from '@/lib/booking/multi-service-chain';
import { chainSpansPeople } from '@/lib/booking/visit-plan';
import { formatPence } from '@/lib/format';
import { hapticSelect } from '@/lib/haptics';
import { AvailabilityOverrideWarnings } from '@/components/booking-wizard/AvailabilityOverrideControls';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { AppointmentCatalogPractitioner } from '@/types/appointment-catalog';

/** Max consecutive services in one visit — matches the server (`services.min(1).max(4)`). */
export const MAX_MULTI_SERVICE_SEGMENTS = 4;

type MultiServiceReviewStepProps = {
  segments: MultiServiceSegment[];
  /** The visit's day (YYYY-MM-DD), named above the times. */
  date?: string | null;
  /** The practitioner the whole visit is with (concrete, never the "any" sentinel). */
  visitPractitioner: AppointmentCatalogPractitioner | null;
  /**
   * Back to the picker with the visit's services ticked (web 2026-09-02: the
   * services are chosen first and the times found for the whole visit, so
   * "add another" here would offer a start the chain may not fit).
   */
  onChangeServices?: () => void;
  onRemoveSegment: (index: number) => void;
  onContinue: () => void;
  /** Inline error from a failed append/remove (e.g. server rejects the chain). */
  errorMessage?: string | null;
  /**
   * With "Override availability" on (web #187): what the engine would have
   * refused, from the dry run. An empty list still shows the box ("Nothing").
   */
  overrideWarnings?: string[] | null;
  /** A walk-in overrides no notice period. */
  isWalkIn?: boolean;
  /**
   * A visit across businesses (web split-visit plan 6.1): each business's name by venue id. With two
   * or more businesses the services are listed under each business's name.
   */
  businessNameOf?: (venueId: string) => string;
};

/** The client's wait before a service with a different person: "5 minute wait", or null. */
function waitBefore(prev: MultiServiceSegment, seg: MultiServiceSegment): string | null {
  const prevEnd = timeToMinutes(prev.startTime) + prev.durationMinutes + (prev.processingTailMinutes ?? 0);
  const wait = timeToMinutes(seg.startTime) - prevEnd;
  if (wait <= 0) return null;
  return wait === 1 ? '1 minute wait' : `${wait} minute wait`;
}

/**
 * Review step for a multi-service (back-to-back) visit. Lists each chosen
 * segment with its auto-computed start/end, lets staff remove an extra or go
 * back to the picker to change the set, then continue to guest details.
 * Mirrors the web `multi_service` step.
 */
export function MultiServiceReviewStep({
  segments,
  date = null,
  visitPractitioner,
  onChangeServices,
  onRemoveSegment,
  onContinue,
  errorMessage,
  overrideWarnings = null,
  isWalkIn = false,
  businessNameOf,
}: MultiServiceReviewStepProps) {
  const { colors } = useTheme();
  const totalPence = chainTotalPence(segments);
  const practitionerName = visitPractitioner?.name ?? segments[0]?.practitionerName ?? '';
  const spansPeople = chainSpansPeople(segments);
  const venueIds = segments.every((s) => s.venueId) ? [...new Set(segments.map((s) => s.venueId!))] : [];
  const byBusiness = businessNameOf && venueIds.length >= 2;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text variant="heading">Review the services</Text>
        {date ? <Text variant="bodyMedium">{formatDayHeading(date)}</Text> : null}
        <Text variant="bodySmall" tone="muted">
          {spansPeople
            ? "Check the services and who each one is with, then continue to the client's details."
            : practitionerName
              ? `Check the services with ${practitionerName}, then continue to the client's details.`
              : "Check the services, then continue to the client's details."}
        </Text>

        <Card>
          {segments.map((seg, index) => {
            const endTime = addMinutesToTime(seg.startTime, seg.durationMinutes);
            const prev = index > 0 ? segments[index - 1]! : null;
            const wait = spansPeople && prev ? waitBefore(prev, seg) : null;
            // A visit across businesses: each business's services under its name.
            const heading =
              byBusiness && seg.venueId && (!prev || prev.venueId !== seg.venueId) ? businessNameOf!(seg.venueId) : null;
            return (
              <View key={`${seg.serviceId}-${index}`}>
                {heading ? (
                  <Text
                    variant="label"
                    tone="secondary"
                    style={[styles.businessHeading, index > 0 ? { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth } : null]}
                    testID={`review-business-${index}`}>
                    {heading}
                  </Text>
                ) : null}
                {wait ? (
                  <Text variant="caption" tone="muted" style={styles.wait}>
                    {wait}
                  </Text>
                ) : null}
              <View
                style={[
                  styles.segmentRow,
                  index > 0 && !heading ? { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth } : null,
                ]}>
                <View style={styles.segmentMain}>
                  <Text variant="bodyMedium">
                    {seg.serviceName}
                    {spansPeople && seg.practitionerName ? ` with ${seg.practitionerName}` : ''}
                  </Text>
                  {/* The line's price includes its add-ons, as its minutes already
                      do, so it adds up to the total; the add-ons are named below.
                      It read "55 min · £35.00" against a £45.00 total. */}
                  <Text variant="caption" tone="muted">
                    {formatBookingTime(seg.startTime)}–{formatBookingTime(endTime)} · {seg.durationMinutes} min
                    {seg.pricePence != null
                      ? ` · ${formatPence(seg.pricePence + (seg.addonTotalPence ?? 0))}`
                      : ''}
                  </Text>
                  {(seg.addonNames?.length ?? 0) > 0 ||
                  (seg.addonTotalPence ?? 0) > 0 ||
                  (seg.addonTotalMinutes ?? 0) > 0 ? (
                    <Text variant="caption" tone="muted">
                      {`Includes ${seg.addonNames?.length ? seg.addonNames.join(', ') : 'add-ons'}`}
                      {(seg.addonTotalMinutes ?? 0) > 0 ? ` · +${seg.addonTotalMinutes} min` : ''}
                      {(seg.addonTotalPence ?? 0) > 0 ? ` · +${formatPence(seg.addonTotalPence ?? 0)}` : ''}
                    </Text>
                  ) : null}
                </View>
                {segments.length > 1 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${seg.serviceName}`}
                    hitSlop={8}
                    onPress={() => {
                      hapticSelect();
                      onRemoveSegment(index);
                    }}
                    style={({ pressed }) => [styles.removeBtn, { opacity: pressed ? 0.6 : 1 }]}>
                    <Text variant="bodySmall" tone="danger">
                      Remove
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              </View>
            );
          })}
          {totalPence > 0 ? (
            <View style={[styles.totalRow, { borderTopColor: colors.border }]}>
              <Text variant="label">Total</Text>
              <Text variant="label" tone="brand">
                {formatPence(totalPence)}
              </Text>
            </View>
          ) : null}
        </Card>

        {onChangeServices ? (
          <Button
            label="Change services"
            variant="secondary"
            fullWidth
            onPress={() => {
              hapticSelect();
              onChangeServices();
            }}
          />
        ) : null}
        <Text variant="caption" tone="muted">
          Up to {MAX_MULTI_SERVICE_SEGMENTS} services in one visit; the times offered are where the
          whole visit fits.
        </Text>

        {overrideWarnings ? (
          <AvailabilityOverrideWarnings
            warnings={overrideWarnings}
            person={visitPractitioner?.name}
            walkIn={isWalkIn}
          />
        ) : null}

        {errorMessage ? (
          <Text variant="bodySmall" tone="danger">
            {errorMessage}
          </Text>
        ) : null}
      </ScrollView>

      <View style={styles.actions}>
        <Button label="Continue to details" fullWidth onPress={onContinue} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: spacing.base },
  scroll: { gap: spacing.base, paddingBottom: spacing.lg },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  segmentMain: { flex: 1, gap: 2 },
  removeBtn: { paddingHorizontal: spacing.xs, paddingVertical: spacing.xs },
  businessHeading: { paddingTop: spacing.md },
  wait: { paddingTop: spacing.xs },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actions: { gap: spacing.sm },
});
