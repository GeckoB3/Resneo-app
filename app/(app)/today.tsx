import { useQueryClient } from '@tanstack/react-query';
import { Stack, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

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
import {
  deriveSetupProgress,
  isOptionalSetupStepKey,
  readSnoozedStepKeys,
  type SetupStep,
} from '@/components/today/setup-checklist-steps';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { PlatformAnnouncementBanners } from '@/components/ui/PlatformAnnouncementBanners';
import { Screen } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { hapticTap } from '@/lib/haptics';
import { queryKeys } from '@/lib/queries/keys';
import { closeTheDayKeyRoot } from '@/lib/queries/useCloseTheDay';
import { useDashboardHome } from '@/lib/queries/useDashboardHome';
import {
  markSetupStepClicked,
  useClickedSetupSteps,
} from '@/lib/queries/useClickedSetupSteps';
import {
  useDismissSetupChecklist,
  useRestoreSetupChecklist,
  useSetupStatus,
  useSnoozeSetupStep,
} from '@/lib/queries/useSetupStatus';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { venueActiveModels } from '@/lib/booking/venue-models';
import { useWebDashboardLink } from '@/lib/sites/useWebDashboardLink';
import { isAppointmentExperience } from '@/lib/venue/venue-experience';
import { useVenueContext } from '@/providers/VenueProvider';
import { minTouchTarget, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { BookingModel } from '@/types/venue';

/** Class, event and resource bookings: not appointments, and not counted as them. */
const OTHER_BOOKING_MODELS: readonly BookingModel[] = ['class_session', 'event_ticket', 'resource_booking'];

// ─── Setup checklist (admin only) ──────────────────────────────────────────

/**
 * Onboarding-aware setup checklist — mirrors the web `dashboard/SetupChecklist`.
 * Steps are model-aware (per-model catalog rows appended via
 * `deriveSetupProgress`), there is a progress bar, and when onboarding is NOT
 * complete the card is the pinned first-run surface: it shows a stronger
 * heading and cannot be dismissed.
 */
export function SetupChecklistCard() {
  const { colors } = useTheme();
  const router = useRouter();
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  // keepPreviousData on the underlying query keeps this stable across token
  // re-keys (see staff-gate-stack-remount); enabled only for admins.
  const setupQuery = useSetupStatus(isAdmin);
  const dismiss = useDismissSetupChecklist();
  const restore = useRestoreSetupChecklist();
  const snooze = useSnoozeSetupStep();
  const { venue } = useVenueContext();
  const venueId = venue?.id ?? null;
  const siteLink = useWebDashboardLink();
  // Tap-through completion for the post-onboarding prompts (web parity).
  const clickedSteps = useClickedSetupSteps(venueId);
  // Web parity: the X confirms first, so one stray tap can't permanently hide
  // the checklist. A Sheet, not Alert.alert (a no-op on react-native-web).
  const [confirmingDismiss, setConfirmingDismiss] = useState(false);
  // Snoozes tapped in this session, applied on top of what the server returned
  // (web parity). Without this the row would sit there until the invalidated
  // dashboard query comes back, which reads as "Not now" having done nothing.
  const [pendingSnoozes, setPendingSnoozes] = useState<readonly string[]>([]);

  const status = setupQuery.data;
  if (!isAdmin || !status) return null;

  const onboardingComplete = status.onboarding_completed;
  const snoozedSteps = new Set([...readSnoozedStepKeys(status), ...pendingSnoozes]);
  const progress = deriveSetupProgress(status, clickedSteps, snoozedSteps);

  // Once onboarding is done, honour the user's dismissal. Pre-onboarding the
  // checklist is the first-run surface and stays pinned regardless.
  if (onboardingComplete && status.setup_checklist_dismissed) {
    // A dismissed checklist with steps still outstanding can be brought back
    // (web QA A-5, 2026-09-23: DELETE /api/venue/setup-checklist-dismiss).
    if (progress.allComplete || progress.incompleteSteps.length === 0) return null;
    return (
      <View style={styles.restoreRow}>
        {restore.isError ? (
          <Text variant="caption" tone="danger" style={styles.restoreError}>
            We could not bring the checklist back. Please try again.
          </Text>
        ) : null}
        <Button
          label="Show setup checklist"
          variant="ghost"
          size="sm"
          loading={restore.isPending}
          onPress={() => {
            hapticTap();
            restore.mutate();
          }}
        />
      </View>
    );
  }

  if (progress.allComplete) return null;

  const { incompleteSteps, completedCount, totalCount, progressPct } = progress;

  const goTo = (route: Href) => {
    hapticTap();
    router.push(route);
  };

  /**
   * Open a step. Tap-through prompts mark themselves complete first, and a step
   * whose tool lives only on the web opens in the browser rather than as a route.
   */
  const openStep = (step: SetupStep) => {
    if (step.completeOnClick && venueId) {
      markSetupStepClicked(venueId, step.key);
    }
    if (step.webPath) {
      hapticTap();
      const base = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');
      // A dashboard path names this venue (`?site=`, web roles plan §6.2b).
      void Linking.openURL(`${base}${siteLink(step.webPath)}`);
      return;
    }
    if (step.route) goTo(step.route);
  };

  /**
   * "Not now" on an optional step. Hides the row immediately and persists in the
   * background; the key is re-checked here because the server rejects anything
   * that is not genuinely optional.
   */
  const snoozeStep = (step: SetupStep) => {
    if (!isOptionalSetupStepKey(step.key)) return;
    hapticTap();
    setPendingSnoozes((prev) => (prev.includes(step.key) ? prev : [...prev, step.key]));
    snooze.mutate(step.key);
  };

  const heading = onboardingComplete
    ? `What's next · ${completedCount}/${totalCount}`
    : `Get your business ready · ${completedCount}/${totalCount}`;
  const subheading = onboardingComplete
    ? 'Showing only what still needs attention.'
    : 'Outstanding tasks to get your business live for clients.';

  return (
    <Card>
      <View style={styles.checklistHeader}>
        <View style={styles.checklistHeaderText}>
          <Text variant="label">{heading}</Text>
          <Text variant="caption" tone="muted" style={styles.checklistSubheading}>
            {subheading}
          </Text>
        </View>
        <View style={styles.checklistHeaderRight}>
          <View style={[styles.progressPill, { backgroundColor: colors.brandSubtle }]}>
            <Text variant="caption" color={colors.brand} style={styles.progressPillText}>
              {progressPct}%
            </Text>
          </View>
          {onboardingComplete ? (
            <Pressable
              onPress={() => {
                hapticTap();
                setConfirmingDismiss(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Dismiss setup checklist"
              hitSlop={12}
              style={styles.dismissHit}>
              <SymbolView
                name={{ ios: 'xmark', android: 'close', web: 'close' }}
                tintColor={colors.textMuted}
                size={16}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Progress bar */}
      <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSunken }]}>
        <View
          style={[
            styles.progressFill,
            { width: `${progressPct}%` as `${number}%`, backgroundColor: colors.brand },
          ]}
        />
      </View>

      <View style={styles.checklist}>
        {incompleteSteps.map((step) => (
          <View key={step.key}>
            <Pressable
              onPress={() => openStep(step)}
              accessibilityRole="button"
              accessibilityLabel={step.label}
              style={({ pressed }) => [
                styles.checklistRow,
                styles.checklistRowTappable,
                pressed && { opacity: 0.6 },
              ]}>
              <Text variant="bodySmall" color={colors.textMuted}>
                ○
              </Text>
              <View style={styles.checklistRowText}>
                <Text variant="bodySmall" tone="secondary" numberOfLines={1}>
                  {step.label}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={2}>
                  {step.description}
                </Text>
              </View>
              <SymbolView
                name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                tintColor={colors.textMuted}
                size={14}
              />
            </Pressable>
            {/* "Not now" for the steps a venue may never do (payments, a test
                booking). A sibling of the row rather than a child, so the two
                touch targets never overlap. */}
            {step.optional ? (
              <View style={styles.snoozeRow}>
                <Button
                  label="Not now"
                  variant="ghost"
                  size="sm"
                  onPress={() => snoozeStep(step)}
                />
              </View>
            ) : null}
          </View>
        ))}
      </View>

      {/* Confirm before dismissing (web parity: the X opens a dialog). */}
      <Sheet visible={confirmingDismiss} onClose={() => setConfirmingDismiss(false)}>
        <View style={styles.dismissConfirm}>
          <View style={styles.dismissConfirmText}>
            <Text variant="title">Dismiss the setup steps?</Text>
            <Text variant="bodySmall" tone="muted">
              This hides the What&apos;s next checklist from your dashboard.
            </Text>
            <Text variant="bodySmall" tone="muted">
              Anything you have not set up yet is still available from the More tab whenever you
              are ready. To see the checklist again, tap &ldquo;Show setup checklist&rdquo; on Today.
            </Text>
          </View>
          <Button
            label="Dismiss setup steps"
            variant="danger"
            fullWidth
            loading={dismiss.isPending}
            onPress={() => {
              setConfirmingDismiss(false);
              dismiss.mutate();
            }}
          />
          <Button
            label="Keep showing"
            variant="secondary"
            fullWidth
            onPress={() => setConfirmingDismiss(false)}
          />
        </View>
      </Sheet>
    </Card>
  );
}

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
  checklistHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  checklistHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  checklistSubheading: {
    marginTop: 2,
  },
  checklistHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  progressPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  progressPillText: {
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
  },
  dismissHit: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissConfirm: {
    gap: spacing.md,
  },
  dismissConfirmText: {
    gap: spacing.xs,
  },
  // A dismissed checklist's "Show setup checklist" link, right-aligned as on the web.
  restoreRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  restoreError: {
    flexShrink: 1,
  },
  progressTrack: {
    height: 6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginTop: spacing.md,
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  checklist: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  checklistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  checklistRowTappable: {
    minHeight: minTouchTarget,
  },
  checklistRowText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  snoozeRow: {
    flexDirection: 'row',
    // Sits under its row, aligned right so it reads as secondary to the step
    // itself rather than competing with it.
    justifyContent: 'flex-end',
  },
  secondarySection: {
    gap: spacing.base,
  },
});
