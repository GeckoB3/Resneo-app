import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { BookingDetailContent } from '@/components/bookings/BookingDetailContent';
import { ActionBarSlotOutlet, ActionBarSlotProvider, useActionBarSlot } from '@/components/bookings/detail/ActionBarSlot';
import { UndoBar } from '@/components/bookings/detail/UndoBar';
import { useBookingDetailRefresh } from '@/components/bookings/detail/useBookingDetailRefresh';
import { useBookingStatusFlow } from '@/components/bookings/detail/useBookingStatusFlow';
import { ErrorState } from '@/components/ui/ErrorState';
import { Screen } from '@/components/ui/Screen';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { ApiError } from '@/lib/api/client';
import type { LinkedBookingContext } from '@/lib/linked/linked-detail-policy';
import { useBookingDetail } from '@/lib/queries/useBookingDetail';
import { useDashboardHome } from '@/lib/queries/useDashboardHome';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { isAppointmentExperience } from '@/lib/venue/venue-experience';
import { useVenueContext } from '@/providers/VenueProvider';
import type { LinkActionLevel } from '@/types/linked-venues';

const LINK_ACTS: readonly LinkActionLevel[] = ['none', 'edit_existing', 'create_edit_cancel'];

type Params = {
  id: string;
  /**
   * A linked venue's booking opened full screen from the diary's sheet: the
   * grant and the venue ride along, since this route has no diary to learn
   * them from. Absent for our own booking.
   */
  linkedAct?: string;
  linkedVenueId?: string;
  linkedVenueName?: string;
  linkedPii?: string;
  linkedPractitionerName?: string;
};

export default function BookingDetailScreen() {
  const { id, linkedAct, linkedVenueId, linkedVenueName, linkedPii, linkedPractitionerName } =
    useLocalSearchParams<Params>();
  const router = useRouter();
  const bookingId = typeof id === 'string' ? id : undefined;
  const detailQuery = useBookingDetail(bookingId);
  const dashboardQuery = useDashboardHome();
  const staffQuery = useStaffMe();
  const { venue } = useVenueContext();
  // Status changes, the unpaid guard and Undo after Cancel, No-show and Complete (DD-3).
  const flow = useBookingStatusFlow(bookingId ?? null, { errorHaptic: true });
  // The panel's primary action bar is drawn below the scroll, fixed at the bottom (DD-16).
  const slot = useActionBarSlot();
  // Pull to refresh (AP-10).
  const refresh = useBookingDetailRefresh(detailQuery.refetch);
  const isAdmin = staffQuery.data?.staff?.role === 'admin';

  // The link context, only when the params spell out a real grant and venue.
  const linked = useMemo<LinkedBookingContext | null>(() => {
    const act = LINK_ACTS.find((a) => a === linkedAct);
    if (!act || typeof linkedVenueId !== 'string' || !linkedVenueId) return null;
    return {
      act,
      venueId: linkedVenueId,
      venueName: typeof linkedVenueName === 'string' && linkedVenueName ? linkedVenueName : 'Linked business',
      pii: linkedPii === '1',
      practitionerName:
        typeof linkedPractitionerName === 'string' && linkedPractitionerName
          ? linkedPractitionerName
          : null,
    };
  }, [linkedAct, linkedVenueId, linkedVenueName, linkedPii, linkedPractitionerName]);

  const actionLoading = flow.actionLoading;

  const payload = dashboardQuery.data;
  const isAppointmentVenue = payload
    ? isAppointmentExperience(
        payload.pricing_tier,
        payload.booking_model,
        payload.enabled_models,
        Boolean(payload.table_focus_secondaries_enabled),
      )
    : isAppointmentExperience(
        venue?.pricing_tier,
        venue?.booking_model,
        venue?.enabled_models,
        false,
      );

  if (!bookingId) {
    return (
      <Screen>
        <ErrorState message="Missing booking id in the route." />
      </Screen>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <Screen padded={false}>
        <DetailSkeleton />
      </Screen>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    const message =
      detailQuery.error instanceof ApiError
        ? detailQuery.error.message
        : detailQuery.error?.message ?? 'Could not load this booking.';
    return (
      <Screen>
        <ErrorState message={message} onRetry={() => void detailQuery.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen scroll={false} padded={false}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} />}>
        <ActionBarSlotProvider store={slot}>
        <BookingDetailContent
          actionLoading={actionLoading}
          booking={detailQuery.data}
          detailPending={detailQuery.isPlaceholderData || detailQuery.isFetching}
          isAdmin={isAdmin}
          isAppointmentVenue={isAppointmentVenue}
          onStatusChange={flow.handleStatusChange}
          onDeleted={() => router.back()}
          fallbackPractitionerName={linked?.practitionerName}
          linked={linked}
        />
        </ActionBarSlotProvider>
      </ScrollView>
      <UndoBar pending={flow.pendingUndo} onUndo={flow.undo} onSendNow={flow.sendNow} />
      <ActionBarSlotOutlet store={slot} />
      {flow.guardSheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 32,
  },
});
