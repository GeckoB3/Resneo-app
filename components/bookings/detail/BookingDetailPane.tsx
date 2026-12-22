import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { BookingDetailContent } from '@/components/bookings/BookingDetailContent';
import { ActionBarSlotOutlet, ActionBarSlotProvider, useActionBarSlot } from '@/components/bookings/detail/ActionBarSlot';
import { UndoBar } from '@/components/bookings/detail/UndoBar';
import { useBookingDetailRefresh } from '@/components/bookings/detail/useBookingDetailRefresh';
import { useBookingStatusFlow } from '@/components/bookings/detail/useBookingStatusFlow';
import { ErrorState } from '@/components/ui/ErrorState';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { ApiError } from '@/lib/api/client';
import type { LinkedBookingContext } from '@/lib/linked/linked-detail-policy';
import { useBookingDetail } from '@/lib/queries/useBookingDetail';
import { useDashboardHome } from '@/lib/queries/useDashboardHome';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { isAppointmentExperience } from '@/lib/venue/venue-experience';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';

type Props = {
  bookingId: string;
  /** A linked venue's booking, with the grant it was opened under. Null for our own. */
  linked?: LinkedBookingContext | null;
  /** The booking was deleted: leave it (back on the route, clear the selection in the split). */
  onDeleted: () => void;
};

/**
 * One booking's full detail, filling whatever holds it: the `booking/[id]` route on a phone, and
 * the right-hand pane of Appointments on a wide tablet (AP-12). The same panel either way: status
 * changes with Undo (DD-3), the primary action fixed at the bottom (DD-16), pull to refresh
 * (AP-10).
 */
export function BookingDetailPane({ bookingId, linked = null, onDeleted }: Props) {
  const detailQuery = useBookingDetail(bookingId);
  const dashboardQuery = useDashboardHome();
  const staffQuery = useStaffMe();
  const { venue } = useVenueContext();
  // Status changes, the unpaid guard and Undo after Cancel, No-show and Complete (DD-3).
  const flow = useBookingStatusFlow(bookingId, { errorHaptic: true });
  // The panel's primary action bar is drawn below the scroll, fixed at the bottom (DD-16).
  const slot = useActionBarSlot();
  // Pull to refresh (AP-10).
  const refresh = useBookingDetailRefresh(detailQuery.refetch);
  const isAdmin = staffQuery.data?.staff?.role === 'admin';

  const payload = dashboardQuery.data;
  const isAppointmentVenue = payload
    ? isAppointmentExperience(
        payload.pricing_tier,
        payload.booking_model,
        payload.enabled_models,
        Boolean(payload.table_focus_secondaries_enabled),
      )
    : isAppointmentExperience(venue?.pricing_tier, venue?.booking_model, venue?.enabled_models, false);

  if (detailQuery.isLoading) {
    return <DetailSkeleton />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    const message =
      detailQuery.error instanceof ApiError
        ? detailQuery.error.message
        : detailQuery.error?.message ?? 'Could not load this booking.';
    return (
      <View style={styles.padded}>
        <ErrorState message={message} onRetry={() => void detailQuery.refetch()} />
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} />}>
        <ActionBarSlotProvider store={slot}>
          <BookingDetailContent
            actionLoading={flow.actionLoading}
            booking={detailQuery.data}
            detailPending={detailQuery.isPlaceholderData || detailQuery.isFetching}
            isAdmin={isAdmin}
            isAppointmentVenue={isAppointmentVenue}
            onStatusChange={flow.handleStatusChange}
            onArrived={flow.handleArrived}
            onDeleted={onDeleted}
            fallbackPractitionerName={linked?.practitionerName}
            linked={linked}
          />
        </ActionBarSlotProvider>
      </ScrollView>
      <UndoBar pending={flow.pendingUndo} onUndo={flow.undo} onSendNow={flow.sendNow} />
      <ActionBarSlotOutlet store={slot} />
      {flow.guardSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  padded: {
    flex: 1,
    padding: spacing.base,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
});
