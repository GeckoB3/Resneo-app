import { useRouter, type Href } from 'expo-router';
import { useRef } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SymbolView } from 'expo-symbols';

import { BookingDetailContent } from '@/components/bookings/BookingDetailContent';
import { ActionBarSlotOutlet, ActionBarSlotProvider, useActionBarSlot } from '@/components/bookings/detail/ActionBarSlot';
import { UndoBar } from '@/components/bookings/detail/UndoBar';
import { useBookingDetailRefresh } from '@/components/bookings/detail/useBookingDetailRefresh';
import { useBookingStatusFlow } from '@/components/bookings/detail/useBookingStatusFlow';
import { useSheetKeyboardScroll } from '@/components/bookings/sheet-scroll-context';
import { ErrorState } from '@/components/ui/ErrorState';
import { Sheet } from '@/components/ui/Sheet';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { useBookingDetail } from '@/lib/queries/useBookingDetail';
import { useDashboardHome } from '@/lib/queries/useDashboardHome';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import type { LinkedBookingContext } from '@/lib/linked/linked-detail-policy';
import { isAppointmentExperience } from '@/lib/venue/venue-experience';
import { useVenueContext } from '@/providers/VenueProvider';
import { minTouchTarget, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

type BookingDetailSheetProps = {
  /** When set, the sheet is visible and loads this booking. */
  bookingId: string | null;
  onClose: () => void;
  /** Optional — open the standalone full-screen detail (the dedicated route). */
  onOpenFull?: (bookingId: string) => void;
  /**
   * Service label from the list row that opened the sheet — keeps the service
   * name in the hero for plain services the detail GET leaves unnamed.
   */
  fallbackServiceName?: string | null;
  /** Practitioner/staff name from the list row — the detail GET omits it. */
  fallbackPractitionerName?: string | null;
  /**
   * Set when the booking belongs to a linked venue and was reached through the
   * link (a partner's column on the diary, its row on the Bookings tab). The
   * same panel opens; the grant decides what it offers
   * (`lib/linked/linked-detail-policy`, web `linkedAct`).
   */
  linked?: LinkedBookingContext | null;
};


/**
 * The full booking command-centre — the same {@link BookingDetailContent} the
 * dedicated `/booking/[id]` screen renders, surfaced inline as a tall,
 * scrollable bottom sheet so staff can open a booking from the calendar grid,
 * the bookings list, or a contact's history without losing their place.
 *
 * The booking's ONE next step (Arrived, Start, Check out or Complete) is pinned to a bar at the
 * bottom of the sheet with More beside it (DD-16), drawn here through the panel's action bar slot
 * so it stays reachable however far the body is scrolled. It is visit-aware: a multi-service
 * visit's Start and Complete stay on its rows, which is what the bar removed on 2026-09-10 got
 * wrong. Above it, Undo after Cancel, No-show and Complete (DD-3). Pull to refresh reads the
 * booking again (AP-10).
 */
export function BookingDetailSheet({
  bookingId,
  onClose,
  onOpenFull,
  fallbackServiceName,
  fallbackPractitionerName,
  linked = null,
}: BookingDetailSheetProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const { venue } = useVenueContext();
  const detailQuery = useBookingDetail(bookingId ?? undefined);
  const dashboardQuery = useDashboardHome();
  const staffQuery = useStaffMe();
  const flow = useBookingStatusFlow(bookingId);
  const slot = useActionBarSlot();
  const refresh = useBookingDetailRefresh(detailQuery.refetch);
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  const scrollRef = useRef<ScrollView>(null);
  const { onScroll, onLayout, onContentSizeChange, spacerStyle } =
    useSheetKeyboardScroll(scrollRef);

  const payload = dashboardQuery.data;
  const isAppointmentVenue = payload
    ? isAppointmentExperience(
        payload.pricing_tier,
        payload.booking_model,
        payload.enabled_models,
        Boolean(payload.table_focus_secondaries_enabled),
      )
    : isAppointmentExperience(venue?.pricing_tier, venue?.booking_model, venue?.enabled_models, false);

  const openFull = () => {
    if (!bookingId) return;
    if (onOpenFull) {
      onOpenFull(bookingId);
    } else if (linked) {
      // The full-screen route has no diary to learn the link from, so the
      // context rides along as params (see `app/(app)/booking/[id].tsx`).
      router.push({
        pathname: '/booking/[id]',
        params: {
          id: bookingId,
          linkedAct: linked.act,
          linkedVenueId: linked.venueId,
          linkedVenueName: linked.venueName,
          linkedPii: linked.pii ? '1' : '0',
          ...(linked.practitionerName ? { linkedPractitionerName: linked.practitionerName } : {}),
        },
      } as Href);
    } else {
      router.push(`/booking/${bookingId}` as Href);
    }
    onClose();
  };

  const booking = detailQuery.data;

  return (
    <Sheet visible={!!bookingId} onClose={onClose} fill maxHeight="94%" keyboardAvoidance="overlay">
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          <Text variant="subheading">{bookingSheetTitle(booking?.inferred_booking_model, isAppointmentVenue)}</Text>
          {linked ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {/* A member of our collective reads by its name alone (2026-11-22). */}
              {linked.inCollective || booking?.viewer_link?.in_collective === true
                ? linked.venueName
                : `Linked · ${linked.venueName}`}
            </Text>
          ) : null}
        </View>
        <View style={styles.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open full screen"
            hitSlop={8}
            onPress={openFull}
            style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.5 : 1 }]}>
            <SymbolView
              name={{ ios: 'arrow.up.left.and.arrow.down.right', android: 'open_in_full', web: 'open_in_full' }}
              tintColor={colors.textMuted}
              size={18}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={8}
            onPress={onClose}
            style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.5 : 1 }]}>
            <SymbolView
              name={{ ios: 'xmark', android: 'close', web: 'close' }}
              tintColor={colors.textMuted}
              size={18}
            />
          </Pressable>
        </View>
      </View>

      {detailQuery.isLoading ? (
        <View style={styles.stateBody}>
          <DetailSkeleton />
        </View>
      ) : detailQuery.isError || !booking ? (
        <View style={styles.stateBody}>
          <ErrorState
            message={
              detailQuery.error instanceof ApiError
                ? detailQuery.error.message
                : detailQuery.error?.message ?? 'Could not load this booking.'
            }
            onRetry={() => void detailQuery.refetch()}
          />
        </View>
      ) : (
        <>
          <ScrollView
            ref={scrollRef}
            refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} />}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onScroll={onScroll}
            onLayout={onLayout}
            onContentSizeChange={onContentSizeChange}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}>
            {/* Keyboard overlays the body; this spacer adds scrollable room at the
                bottom so the focused field can be lifted clear of the keyboard. */}
            <Animated.View style={spacerStyle}>
              <ActionBarSlotProvider store={slot}>
              <BookingDetailContent
                actionLoading={flow.actionLoading}
                booking={booking}
                detailPending={detailQuery.isPlaceholderData || detailQuery.isFetching}
                isAdmin={isAdmin}
                isAppointmentVenue={isAppointmentVenue}
                onStatusChange={flow.handleStatusChange}
                onArrived={flow.handleArrived}
                onDeleted={onClose}
                onOpenedSale={onClose}
                onLeave={onClose}
                fallbackServiceName={fallbackServiceName}
                fallbackPractitionerName={fallbackPractitionerName}
                linked={linked}
              />
              </ActionBarSlotProvider>
            </Animated.View>
          </ScrollView>
          <UndoBar pending={flow.pendingUndo} onUndo={flow.undo} onSendNow={flow.sendNow} />
          <ActionBarSlotOutlet store={slot} />
        </>
      )}

      {/* Inside this Sheet on purpose: a Modal nested in the presented Modal's
          own tree is the pattern that works on iOS (same as Modify/Deposit).
          A sibling would present from the root while this one is up. */}
      {flow.guardSheet}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  headerTitle: {
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconBtn: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateBody: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing['2xl'],
  },
});

/**
 * The sheet's heading. A class, event or resource booking at an appointments
 * venue read "Appointment", which it is not.
 */
export function bookingSheetTitle(model: string | null | undefined, isAppointmentVenue: boolean): string {
  switch (model) {
    case 'class_session':
      return 'Class booking';
    case 'event_ticket':
      return 'Event booking';
    case 'resource_booking':
      return 'Resource booking';
    case 'table_reservation':
      return 'Booking';
    default:
      return isAppointmentVenue ? 'Appointment' : 'Booking';
  }
}
