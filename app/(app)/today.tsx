import { useQueryClient } from '@tanstack/react-query';
import { Stack, useRouter, type Href } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { AlertsCard } from '@/components/today/AlertsCard';
import { BookingTypeChips } from '@/components/today/BookingTypeChips';
import { CapacityCard } from '@/components/today/CapacityCard';
import { CheckoutOfferCard } from '@/components/today/CheckoutOfferCard';
import { CloseTheDayCard } from '@/components/today/CloseTheDayCard';
import { DiarySection } from '@/components/today/DiarySection';
import { ForecastChart } from '@/components/today/ForecastChart';
import { GreetingHeader } from '@/components/today/GreetingHeader';
import { HeatmapWeek } from '@/components/today/HeatmapWeek';
import { KpiGrid } from '@/components/today/KpiGrid';
import { ClientErasureRequestsHomeCard } from '@/components/today/ClientErasureRequestsHomeCard';
import { ChargesOffWarningHomeCard } from '@/components/today/ChargesOffWarningHomeCard';
import { FeesToChargeHomeCard } from '@/components/today/FeesToChargeHomeCard';
import { LowStockHomeCard } from '@/components/today/LowStockHomeCard';
import { WaitingForCardHomeCard } from '@/components/today/WaitingForCardHomeCard';
import { DepositsWaitingHomeCard } from '@/components/today/DepositsWaitingHomeCard';
import { TillHomeCard } from '@/components/today/TillHomeCard';
import { NewBookingsCard } from '@/components/reports/NewBookingsCard';
import { CollectRequestsCard } from '@/components/pos/CollectRequests';
import { PosSetupCard } from '@/components/pos/setup/SetupCard';
import { GoLiveCard } from '@/components/today/GoLiveCard';
import { SetupChecklistCard } from '@/components/today/SetupChecklistCard';
import { ErrorState } from '@/components/ui/ErrorState';
import { PlatformAnnouncementBanners } from '@/components/ui/PlatformAnnouncementBanners';
import { Screen } from '@/components/ui/Screen';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { queryKeys } from '@/lib/queries/keys';
import { closeTheDayKeyRoot } from '@/lib/queries/useCloseTheDay';
import { useDashboardHome } from '@/lib/queries/useDashboardHome';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { venueActiveModels } from '@/lib/booking/venue-models';
import { isAppointmentExperience } from '@/lib/venue/venue-experience';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';
import type { BookingModel } from '@/types/venue';

/** Class, event and resource bookings: not appointments, and not counted as them. */
const OTHER_BOOKING_MODELS: readonly BookingModel[] = ['class_session', 'event_ticket', 'resource_booking'];

// ─── Setup checklist (admin only) ──────────────────────────────────────────

// Lives in its own file since Phase 2 (web parity FR-6b, FR-7, FR-15); still importable from here.
export { SetupChecklistCard };

// ─── Secondary booking activity (hybrid table venues) ───────────────────────

/**
 * "Other booking types" — for table-focus venues that also run secondary models.
 * Reuses the KPI grid (driven by the secondary `today` stats) + the forecast
 * chart (secondary `forecast`). Mirrors the web's secondary-activity block.
 */
function SecondaryActivitySection({
  secondary,
}: {
  secondary: NonNullable<
    ReturnType<typeof useDashboardHome>['data']
  >['secondary_booking_activity'];
}) {
  if (!secondary) return null;

  const { today, forecast } = secondary;
  // The secondary `today` is a subset of the full stats; pad the dining-only
  // fields KpiGrid reads so it renders without the table/in-house figures.
  const todayStats = {
    covers: today.covers,
    bookings: today.bookings,
    confirmed: today.confirmed,
    pending: today.pending,
    seated: today.seated,
    revenue: today.revenue,
    next_booking: today.next_booking,
    peak_in_house_covers: 0,
    concurrent_cap: null,
    peak_fill_percent: null,
    covers_in_house_now: 0,
    arriving_within_30_min: 0,
  };

  return (
    <View style={styles.secondarySection}>
      <Text variant="label">Other booking types</Text>
      {/* Secondary models are appointment-style (events/classes/resources). */}
      <KpiGrid today={todayStats} isAppointment forecast={forecast} />
      {forecast.length > 0 ? (
        <ForecastChart days={forecast} isAppointment title="7-day other bookings" />
      ) : null}
    </View>
  );
}

// ─── Main screen ───────────────────────────────────────────────────────────

export default function TodayScreen() {
  const query = useDashboardHome();
  const queryClient = useQueryClient();
  const { venue } = useVenueContext();
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  const router = useRouter();

  const payload = query.data;
  const isAppointment = isAppointmentExperience(
    payload?.pricing_tier ?? venue?.pricing_tier,
    payload?.booking_model ?? venue?.booking_model,
    (payload?.enabled_models as readonly string[] | null | undefined) ?? venue?.enabled_models,
    Boolean(payload?.table_focus_secondaries_enabled),
  );
  const tableFocusSecondariesEnabled = Boolean(payload?.table_focus_secondaries_enabled);

  const header = <Stack.Screen options={{ headerShown: true, title: 'Today' }} />;

  if (query.isLoading) {
    return (
      <Screen padded={false}>
        {header}
        <DetailSkeleton />
      </Screen>
    );
  }

  if (query.isError || !payload) {
    const message =
      query.error instanceof ApiError ? query.error.message : "Could not load today's summary.";
    return (
      <Screen>
        {header}
        <ErrorState message={message} onRetry={() => void query.refetch()} />
      </Screen>
    );
  }

  const { today, forecast = [], alerts = [], recent_bookings, heatmap = [] } = payload;

  // The tiles count appointments only on an appointments venue (web QA A-2,
  // 2026-09-23), but the diary lists every booking today, classes, events and
  // resources included. With any of those on, the diary is "Today's bookings".
  const activeModels = venueActiveModels({
    booking_model: (payload.booking_model ?? venue?.booking_model) as BookingModel | undefined,
    active_booking_models: (payload.active_booking_models ?? venue?.active_booking_models) as
      | BookingModel[]
      | undefined,
    enabled_models: (payload.enabled_models ?? venue?.enabled_models) as BookingModel[] | undefined,
  });
  const diaryListsOtherTypes =
    isAppointment && OTHER_BOOKING_MODELS.some((model) => activeModels.has(model));

  // Compute total bookings across all models for "N more" link
  const bookingsCountAllModes = payload.today_by_booking_model
    ? Object.values(payload.today_by_booking_model).reduce((sum, c) => sum + c, 0)
    : today.bookings;

  return (
    <Screen scroll={false} padded={false}>
      {header}
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => {
              void query.refetch();
              // The Till and Low stock cards read their own routes; pull to refresh reads them again.
              void queryClient.invalidateQueries({
                queryKey: queryKeys.pos.all(),
                predicate: (q) => q.queryKey[2] === 'till-sessions' || q.queryKey[2] === 'low-stock',
              });
              // Fees to charge reads its own route too.
              void queryClient.invalidateQueries({ queryKey: queryKeys.feesToCharge.all() });
              // So does the waiting-for-payment card.
              void queryClient.invalidateQueries({ queryKey: queryKeys.depositsWaiting.all() });
              // And Close the day.
              void queryClient.invalidateQueries({ queryKey: closeTheDayKeyRoot() });
            }}
          />
        }>
        {/* ResNeo's announcements, at the top as across the web dashboard. */}
        <PlatformAnnouncementBanners />

        {/* Greeting + quick-action buttons */}
        <GreetingHeader isAppointment={isAppointment} timeZone={venue?.timezone} />

        {/* "Waiting for you": sales the web till sent to this phone (POS app step 2). Hidden when
            none wait, and at venues without POS. */}
        <CollectRequestsCard />

        {/* Close the day (web UX review DD-13, DD-14): once the last appointment has ended, the visits
            not settled yet, earlier ones this week and open sales from earlier days, each with its
            outcomes. Staff choose every one. Hidden when none wait, and on an older server. */}
        <CloseTheDayCard />

        {/* Fees to charge (web Docs/fees-to-charge-plan.md §2.3): no-show and late-cancellation fees
            still to charge, first since each has a deadline. Admins only; hidden when none. */}
        <FeesToChargeHomeCard />

        {/* Clients who deleted their ResNeo account and asked to be deleted (web PLAT-30). Admins
            answer them; Review opens Clients. Hidden when none. */}
        <ClientErasureRequestsHomeCard />

        {/* Stripe cannot take charges yet (web R1122-CS1): the paid services, classes and events
            clients cannot book online, and what to do. Admins only; hidden when none. */}
        <ChargesOffWarningHomeCard />

        {/* Card on file (plan §6.5): upcoming bookings waiting for a card. Hidden when none. */}
        <WaitingForCardHomeCard />

        {/* Deposits (web deposit-handling plan DH3): upcoming bookings still owing their deposit,
            each with its deadline, Send payment link and Keep without deposit. Hidden when none. */}
        <DepositsWaitingHomeCard />

        {/* Go live (AP-1, owner decision 5): admins, until set-up is finished. Hides itself after. */}
        <GoLiveCard />

        {/* Setup checklist (admin-only; pinned pre-onboarding, dismissible after) */}
        <SetupChecklistCard />

        {/* Checkout's offer (POS Part 5): admins of a venue ResNeo offers it to, while it is off,
            until they hide it. Hides itself otherwise. */}
        <CheckoutOfferCard />

        {/* "Finish setting up Checkout" (POS Part 4): admins, while Checkout is on and a step is
            left, until they hide it. Hides itself otherwise. */}
        <PosSetupCard place="today" />

        {/* Till and Low stock (web home parity): only with POS on, and only while the venue counts
            cash in till sessions / tracks stock. Each hides itself otherwise. */}
        <TillHomeCard />
        <LowStockHomeCard />

        {/* KPI tiles (primary tile carries the inline forecast sparkline) */}
        <KpiGrid
          today={today}
          isAppointment={isAppointment}
          countsAppointments={isAppointment}
          forecast={forecast}
        />

        {/* Bookings MADE today, this week and this month, whatever date each is for (web 2026-09-18) */}
        <NewBookingsCard summary={payload.new_bookings} onOpenReport={isAdmin ? () => router.push('/reports?tab=new-bookings' as Href) : undefined} />

        {/* Today by booking type chips (multi-model venues) */}
        {payload.today_by_booking_model &&
        Object.keys(payload.today_by_booking_model).length > 1 &&
        !tableFocusSecondariesEnabled ? (
          <BookingTypeChips todayByBookingModel={payload.today_by_booking_model} />
        ) : null}

        {/* Capacity panel (table/restaurant venues only) */}
        {!isAppointment ? <CapacityCard today={today} /> : null}

        {/* 7-day capacity heatmap outlook (table/restaurant venues only) */}
        {!isAppointment && heatmap.length > 0 ? <HeatmapWeek days={heatmap} /> : null}

        {/* Alerts */}
        <AlertsCard alerts={alerts} />

        {/* 7-day forecast chart */}
        {forecast.length > 0 ? (
          <ForecastChart days={forecast} isAppointment={isAppointment} />
        ) : null}

        {/* Secondary booking activity (hybrid table venues with add-on models) */}
        {tableFocusSecondariesEnabled && payload.secondary_booking_activity ? (
          <SecondaryActivitySection secondary={payload.secondary_booking_activity} />
        ) : null}

        {/* Today's bookings diary with tappable rows */}
        <DiarySection
          recentBookings={recent_bookings}
          isAppointment={isAppointment}
          tableFocusSecondariesEnabled={tableFocusSecondariesEnabled}
          listsOtherTypes={diaryListsOtherTypes}
          totalCount={bookingsCountAllModes}
        />

        <View style={styles.spacer} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.base,
    gap: spacing.base,
  },
  spacer: {
    height: spacing.xl,
  },
  secondarySection: {
    gap: spacing.base,
  },
});
