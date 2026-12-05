import type { Dispatch, SetStateAction } from 'react';
import { StyleSheet, View } from 'react-native';

import { WhoCancelledChoice, type useCancelWithWhoQuestion } from '@/components/bookings/detail/WhoCancelled';
import { PosCheckoutButton } from '@/components/pos/PosCheckoutButton';
import { UseStockButton } from '@/components/retail/UseStockButton';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { ACTION_COLORS, primaryActionColors } from '@/lib/booking/booking-action-colors';
import type { BookingDetailView } from '@/lib/booking/booking-detail-view-model';
import { cancelNoticeLine, laneCancellationPolicy } from '@/lib/booking/cancel-notice-line';
import {
  CANCEL_ALL_WITH_US_LABEL,
  CANCEL_THIS_SERVICE_LABEL,
  cancelScopeQuestion,
  type CancelScope,
} from '@/lib/booking/cancel-scope';
import { isTableReservationBooking } from '@/lib/booking/infer-booking-row-model';
import type { LinkedBookingContext } from '@/lib/linked/linked-detail-policy';
import type { useSetBookingAttendance } from '@/lib/queries/useBookingMutations';
import type { useCommunicationPolicies } from '@/lib/queries/useCommunications';
import type { useVisitPartnerLines } from '@/lib/queries/useVisitPartnerLines';
import { serviceWithPersonAt } from '@/lib/venue/member-label';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { BookingDetail, BookingStatus } from '@/types/booking-detail';

type PartnerLine = NonNullable<ReturnType<ReturnType<typeof useVisitPartnerLines>['get']>>[number];

/**
 * The booking detail's status card (codebase health plan 5.4.3): the inline primary step, the
 * attendance and payment toolbar, then the undo and destructive row with the cancel-scope and
 * "Who cancelled?" questions and the no-show hint. Moved verbatim from `BookingDetailContent`, which
 * keeps the state and handlers and passes them in.
 */
type BookingStatusCardProps = {
  booking: BookingDetail;
  /** The panel's view model. */
  view: BookingDetailView;
  actionLoading: boolean;
  onOpenedSale: (() => void) | undefined;
  attendance: Pick<ReturnType<typeof useSetBookingAttendance>, 'isPending'>;
  toggleAttendance: (field: 'staff_attendance_confirmed' | 'client_arrived', next: boolean) => void;
  handleActionPress: (target: BookingStatus, label: string, destructive?: boolean) => void;
  openTakePayment: () => void;
  /** The status whose button is armed ("Tap to confirm"). */
  pendingConfirm: BookingStatus | null;
  noShowAllowed: boolean;
  noShowGraceMinutes: number;
  /** The other businesses' live services on this visit, which a cancel here leaves booked. */
  otherPartLines: PartnerLine[];
  cancelChoiceOpen: boolean;
  setCancelChoiceOpen: Dispatch<SetStateAction<boolean>>;
  chooseCancel: (scope: CancelScope) => void;
  cancellationPolicies: Pick<ReturnType<typeof useCommunicationPolicies>, 'data'>;
  linked: LinkedBookingContext | null;
  whoCancelled: ReturnType<typeof useCancelWithWhoQuestion>;
};

export function BookingStatusCard({
  booking,
  view,
  actionLoading,
  onOpenedSale,
  attendance,
  toggleAttendance,
  handleActionPress,
  openTakePayment,
  pendingConfirm,
  noShowAllowed,
  noShowGraceMinutes,
  otherPartLines,
  cancelChoiceOpen,
  setCancelChoiceOpen,
  chooseCancel,
  cancellationPolicies,
  linked,
  whoCancelled,
}: BookingStatusCardProps) {
  const { colors } = useTheme();
  const {
    guestName, serviceName, primaryAction, revertAction, revertIsInstant, destructiveActions,
    isPaidInPerson, posCheckout, staffConfirmed, arrived, showAttendanceConfirmToggle,
    cancelNeedsChoice, cardArrived, cardPayment, showInlinePrimary, showToolbarRow,
  } = view;

  return (
      <Card>
        {showInlinePrimary && primaryAction ? (
          <Button
            label={primaryAction.label}
            variant="primary"
            customColors={primaryActionColors(primaryAction.target)}
            size="md"
            fullWidth
            loading={actionLoading}
            onPress={() => handleActionPress(primaryAction.target, primaryAction.label)}
            style={styles.primaryAction}
          />
        ) : null}
        {showToolbarRow ? (
          <View style={styles.toolbarGrid}>
            {posCheckout && cardPayment ? (
              <View style={styles.toolbarCell}>
                <PosCheckoutButton bookingId={booking.id} onOpened={onOpenedSale} />
              </View>
            ) : null}
            {posCheckout ? (
              // POS app step 4b: products used in this treatment (Track stock on only).
              <UseStockButton
                bookingId={booking.id}
                label={[booking.booking_time?.slice(0, 5), guestName].filter(Boolean).join(', ')}
                containerStyle={styles.toolbarCell}
              />
            ) : cardPayment ? (
              <View style={styles.toolbarCell}>
                <Button
                  label={isPaidInPerson ? 'Paid' : 'Take payment'}
                  variant="secondary"
                  customColors={
                    isPaidInPerson ? ACTION_COLORS.complete : ACTION_COLORS.payment
                  }
                  size="sm"
                  fullWidth
                  onPress={openTakePayment}
                />
              </View>
            ) : null}
            {cardArrived ? (
              <View style={styles.toolbarCell}>
                <Button
                  label={arrived ? 'Clear arrived' : 'Arrived'}
                  variant="secondary"
                  customColors={arrived ? undefined : ACTION_COLORS.arrived}
                  size="sm"
                  fullWidth
                  loading={attendance.isPending}
                  onPress={() => toggleAttendance('client_arrived', !arrived)}
                />
              </View>
            ) : null}
            {showAttendanceConfirmToggle ? (
              <View style={styles.toolbarCell}>
                <Button
                  label={staffConfirmed ? 'Unconfirm' : 'Confirm'}
                  variant="secondary"
                  customColors={staffConfirmed ? undefined : ACTION_COLORS.confirm}
                  size="sm"
                  fullWidth
                  loading={attendance.isPending}
                  onPress={() => toggleAttendance('staff_attendance_confirmed', !staffConfirmed)}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        {revertAction || destructiveActions.length > 0 ? (
          <>
            {showInlinePrimary || showToolbarRow ? (
              <View style={[styles.toolbarDivider, { backgroundColor: colors.border }]} />
            ) : null}
            <View style={styles.toolbarGrid}>
              {revertAction ? (
                <View style={styles.toolbarCell}>
                  <Button
                    label={
                      !revertIsInstant && pendingConfirm === revertAction.target
                        ? 'Tap to confirm'
                        : revertAction.label
                    }
                    variant="ghost"
                    size="sm"
                    fullWidth
                    loading={actionLoading}
                    onPress={() =>
                      handleActionPress(revertAction.target, revertAction.label, !revertIsInstant)
                    }
                  />
                </View>
              ) : null}
              {destructiveActions.map((action) => {
                // No-show stays disabled until the venue's grace window lapses.
                const noShowGated = action.target === 'No-Show' && !noShowAllowed;
                return (
                  <View key={`${action.target}-${action.label}`} style={styles.toolbarCell}>
                    <Button
                      label={pendingConfirm === action.target ? 'Tap to confirm' : action.label}
                      variant="danger"
                      size="sm"
                      fullWidth
                      disabled={noShowGated}
                      loading={actionLoading}
                      onPress={() =>
                        handleActionPress(action.target, action.label, action.destructive)
                      }
                    />
                  </View>
                );
              })}
            </View>
            {otherPartLines.length > 0 &&
            (pendingConfirm === 'Cancelled' || (cancelChoiceOpen && cancelNeedsChoice)) ? (
              <Text variant="bodySmall" testID="cancel-keeps-other-parts" style={styles.cancelKeeps}>
                {`${guestName} keeps ${otherPartLines
                  .map((l) => serviceWithPersonAt(l.service_name, l.person_name, l.venue_name))
                  .join(', ')}. ${cancelNoticeLine({
                  policy: linked
                    ? null
                    : laneCancellationPolicy(
                        cancellationPolicies.data,
                        isTableReservationBooking(booking) ? 'table' : 'appointments_other',
                      ),
                  guestEmail: booking.guest?.email ?? booking.guest_email ?? null,
                  guestPhone: booking.guest?.phone ?? null,
                  contactsHidden: booking.contacts_hidden === true,
                })}`}
              </Text>
            ) : null}
            {cancelChoiceOpen &&
            cancelNeedsChoice &&
            destructiveActions.some((a) => a.target === 'Cancelled') ? (
              <View style={styles.cancelChoice} testID="cancel-scope-choice">
                <Text variant="bodySmall">{cancelScopeQuestion(serviceName, guestName)}</Text>
                <View style={styles.toolbarGrid}>
                  <View style={styles.toolbarCell}>
                    <Button
                      label={CANCEL_THIS_SERVICE_LABEL}
                      variant="danger"
                      size="sm"
                      fullWidth
                      loading={actionLoading}
                      onPress={() => chooseCancel('service')}
                    />
                  </View>
                  <View style={styles.toolbarCell}>
                    <Button
                      label={CANCEL_ALL_WITH_US_LABEL}
                      variant="danger"
                      size="sm"
                      fullWidth
                      loading={actionLoading}
                      onPress={() => chooseCancel('part')}
                    />
                  </View>
                </View>
                <Button
                  label="Keep the booking"
                  variant="ghost"
                  size="sm"
                  fullWidth
                  onPress={() => setCancelChoiceOpen(false)}
                />
              </View>
            ) : null}
            {whoCancelled.asking ? (
              <WhoCancelledChoice
                message={whoCancelled.message}
                loading={actionLoading}
                onChoose={whoCancelled.choose}
                onBack={whoCancelled.dismiss}
              />
            ) : null}
            {destructiveActions.some((a) => a.target === 'No-Show') && !noShowAllowed ? (
              <Text variant="caption" tone="muted" style={styles.noShowHint}>
                No-show can be marked {noShowGraceMinutes} minutes after the start time.
              </Text>
            ) : null}
          </>
        ) : null}
      </Card>
  );
}

const styles = StyleSheet.create({
  cancelChoice: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  cancelKeeps: {
    marginTop: spacing.sm,
  },
  noShowHint: {
    marginTop: spacing.sm,
  },
  primaryAction: {
    marginBottom: spacing.sm,
  },
  toolbarCell: {
    flexBasis: '47%',
    flexGrow: 1,
  },
  toolbarDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.sm,
  },
  toolbarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
