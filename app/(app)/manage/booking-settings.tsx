import { Stack, useRouter } from 'expo-router';
import { COLLECTIVE_FLAG_ROWS, collectiveSettingsCopy, collectiveSettingsParams } from '@/lib/linked/collective-settings-copy';
import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BookingSettingsPayments } from '@/components/payments/InPersonPayments';
import { BookingPageClosedCard } from '@/components/manage/BookingPageClosedCard';
import { MinBookingGapRow } from '@/components/manage/MinBookingGapRow';
import { parseMinBookingGap, type MinBookingGapMinutes } from '@/lib/booking/min-booking-gap';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { useJustSaved, useLeaveGuard } from '@/components/ui/DiscardGuard';
import { ErrorState } from '@/components/ui/ErrorState';
import { IconButton } from '@/components/ui/IconButton';
import { Screen } from '@/components/ui/Screen';
import { ScreenWaiting } from '@/components/ui/ScreenWaiting';
import { StickySaveBar } from '@/components/ui/StickySaveBar';
import { OpenClassProductsLink } from '@/components/manage/OpenClassProductsLink';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { COLLECTIVE_SETTINGS_ROUTE, settingsCopy } from '@/lib/collective-area/settings-copy';
import { hapticSuccess, hapticTap, hapticWarning } from '@/lib/haptics';
import { isStaleCollectiveSave } from '@/lib/queries/useCollectiveSettings';
import {
  useFeatureFlags,
  useUpdateFeatureFlags,
  useUpdateVenue,
  type FeatureFlagsCalendar,
} from '@/lib/queries/useVenueSettings';
import { useOpenWebDashboard } from '@/lib/web/useOpenWebDashboard';
import { TreatmentRecordsSwitchCard } from '@/components/treatment-records/TreatmentRecordsSwitchCard';
import { useToast } from '@/providers/ToastProvider';
import { useVenueContext } from '@/providers/VenueProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type {
  AppointmentsFeatureFlagKey,
  BookingModel,
  ResolvedAppointmentsFeatureFlags,
  VenueFeatureFlagsRaw,
} from '@/types/venue';
import { personAtBusiness } from '@/lib/venue/member-label';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Tiers that get the Appointments-plan peer model UI. */
function isAppointmentsPlanTier(tier: string | null): boolean {
  return tier === 'light' || tier === 'plus' || tier === 'appointments';
}

/**
 * Seed a calendar priority order from the saved `calendar_order`, then append any
 * calendars not present in it (so newly-added calendars show at the end) and drop
 * ids no longer in `calendars`. Mirrors the web settings section.
 */
function buildCalendarOrder(
  calendars: FeatureFlagsCalendar[],
  savedOrder: string[],
): string[] {
  const ids = new Set(calendars.map((c) => c.id));
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const id of savedOrder) {
    if (ids.has(id) && !seen.has(id)) {
      ordered.push(id);
      seen.add(id);
    }
  }
  for (const c of calendars) {
    if (!seen.has(c.id)) {
      ordered.push(c.id);
      seen.add(c.id);
    }
  }
  return ordered;
}

/** Stable empty array so the feature-flags loading state doesn't churn deps. */
const EMPTY_CALENDARS: FeatureFlagsCalendar[] = [];

// ---------------------------------------------------------------------------
// Booking-model lists
// ---------------------------------------------------------------------------

/** Four peer models shown on Appointments-plan venues (none pinned read-only). */
const APPOINTMENTS_PLAN_MODELS: {
  model: BookingModel;
  label: string;
  hint: string;
  /** In-app route for "Manage →"; null = external web link */
  appRoute: string | null;
  webPath: string;
}[] = [
  {
    model: 'unified_scheduling',
    label: 'Appointments & services',
    hint: 'Take bookings against calendars, people, or rooms with services and durations.',
    appRoute: '/(app)/(tabs)/calendar',
    webPath: '/dashboard/calendar',
  },
  {
    model: 'event_ticket',
    label: 'Ticketed events',
    hint: 'Sell tickets for dated events from your public page.',
    appRoute: null,
    webPath: '/dashboard/event-manager',
  },
  {
    model: 'class_session',
    label: 'Classes & sessions',
    hint: 'Recurring or one-off classes with timetables and rosters.',
    appRoute: null,
    webPath: '/dashboard/class-timetable',
  },
  {
    model: 'resource_booking',
    label: 'Resources & facilities',
    hint: 'Bookable rooms, courts, or equipment by time window.',
    appRoute: null,
    webPath: '/dashboard/resource-timeline',
  },
];

/** Secondary models for non-Appointments-plan venues. */
const SECONDARY_MODELS: {
  model: BookingModel;
  label: string;
  hint: string;
}[] = [
  { model: 'class_session', label: 'Classes', hint: 'Group sessions with attendee capacity' },
  { model: 'event_ticket', label: 'Events', hint: 'Ticketed one-off experiences' },
  { model: 'resource_booking', label: 'Resources', hint: 'Bookable rooms or equipment' },
];

const MODEL_LABELS: Record<string, string> = {
  table_reservation: 'Tables',
  practitioner_appointment: 'Appointments',
  unified_scheduling: 'Appointments',
  event_ticket: 'Events',
  class_session: 'Classes',
  resource_booking: 'Resources',
};

// ---------------------------------------------------------------------------
// Feature flag metadata
// ---------------------------------------------------------------------------

type WaitlistMode = 'notify_in_order' | 'staff_choose' | 'notify_all';

/**
 * Mode metadata mirrored from the web `WAITLIST_MODE_LABELS`
 * (`C:\Resneo/src/lib/booking/waitlist-config.ts`) so the in-app selector reads
 * identically to Settings → Features on the web dashboard. Order matches the
 * web `APPOINTMENT_WAITLIST_MODES` (staff_choose first).
 */
const WAITLIST_MODES: { mode: WaitlistMode; title: string; description: string }[] = [
  {
    mode: 'staff_choose',
    title: 'Staff choose',
    description:
      'When a slot opens, staff see a banner and choose who to offer it to, or use Offer appointment for the first matching client.',
  },
  {
    mode: 'notify_in_order',
    title: 'First in line, notify in order',
    description:
      'The first matching client is notified by email and SMS. If they do not book within 30 minutes, the next client is notified. The slot stays open on your booking page throughout.',
  },
  {
    mode: 'notify_all',
    title: 'Offer to all',
    description:
      'Every matching client is notified at once. The slot stays open, and whoever books first gets it.',
  },
];

const FLAG_META: {
  key: AppointmentsFeatureFlagKey;
  title: string;
  description: string;
  /** If true, show toggle but mark it as web-only (disabled). */
  webOnly?: boolean;
}[] = [
  {
    key: 'any_available_practitioner',
    title: 'Any available practitioner',
    description:
      'Clients can book the next available slot without choosing a specific person. Available times are shared across everyone who offers that service.',
  },
  {
    key: 'staff_first_booking_flow',
    title: 'Staff-first booking',
    description:
      "Clients choose a team member first, then that person's services. Applies to your booking pages and to bookings you take yourself.",
  },
  {
    key: 'guest_self_reschedule',
    title: 'Client self-reschedule',
    description:
      'Clients can change their appointment date and time from the link in their confirmation email.',
  },
  {
    key: 'waitlist_v2',
    title: 'Appointment waitlist',
    description:
      'When fully booked, clients can join a waitlist for their preferred date, time, and service.',
  },
  {
    key: 'class_commerce_enabled',
    title: 'Class packs, courses & memberships',
    description:
      'Prepaid class packs, fixed-session courses, and recurring membership plans. Set them up in Class products.',
    webOnly: true,
  },
];

function waitlistModeFromRaw(raw: VenueFeatureFlagsRaw): WaitlistMode {
  const mode = (raw as { waitlist_config?: { mode?: string } }).waitlist_config?.mode;
  if (mode === 'staff_choose' || mode === 'notify_in_order' || mode === 'notify_all') {
    return mode;
  }
  return 'notify_in_order';
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/**
 * A host changing a collective setting from its own Booking settings is asked first (web
 * card-on-file plan §21.3 item 3): "This changes it for every business in {collective}." The
 * returned `ask` runs the change straight away when no question is needed.
 */
function useCollectiveChangeQuestion(collective: { name: string; is_host: boolean } | null) {
  const [pending, setPending] = useState<(() => void) | null>(null);
  const ask = (run: () => void, collectiveSetting: boolean) => {
    if (collective?.is_host && collectiveSetting) {
      setPending(() => run);
      return;
    }
    run();
  };
  const sheet = (
    <ConfirmSheet
      visible={pending !== null}
      title={settingsCopy('set.bs.confirmTitle')}
      message={settingsCopy('set.bs.confirmBody', { collective: collective?.name ?? '' })}
      confirmLabel={settingsCopy('set.bs.confirmYes')}
      cancelLabel={settingsCopy('set.bs.confirmNo')}
      destructive={false}
      onClose={() => setPending(null)}
      onConfirm={() => {
        const run = pending;
        setPending(null);
        run?.();
      }}
    />
  );
  return { ask, sheet };
}

/** Under each collective row: where every collective setting is (§21.3 item 3). */
function SeeAllCollectiveSettings() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(COLLECTIVE_SETTINGS_ROUTE as Parameters<typeof router.push>[0])}
      hitSlop={8}
      style={styles.seeAll}
      testID="see-all-collective-settings">
      <Text variant="caption" tone="brand">
        {settingsCopy('set.bs.seeAll')}
      </Text>
    </Pressable>
  );
}

// SectionDivider was defined but is not currently used in the rendered tree.
// Keeping it prefixed to satisfy the no-unused-vars rule without deleting the component.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function SectionDivider() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.border,
        marginVertical: spacing.xs,
      }}
    />
  );
}

interface SettingRowProps {
  label: string;
  hint?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
  isLast?: boolean;
}

function SettingRow({ label, hint, value, onValueChange, disabled, isLast }: SettingRowProps) {
  const { colors } = useTheme();
  return (
    <>
      <View style={styles.settingRow}>
        <View style={styles.settingText}>
          <Text variant="bodyMedium">{label}</Text>
          {hint ? (
            <Text variant="caption" tone="muted">
              {hint}
            </Text>
          ) : null}
        </View>
        <Switch
          value={value}
          onValueChange={onValueChange}
          disabled={disabled}
          accessibilityLabel={label}
          trackColor={{ true: colors.brand }}
        />
      </View>
      {!isLast ? (
        <View
          style={[styles.rowDivider, { backgroundColor: colors.border }]}
        />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Feature Flags Card
// ---------------------------------------------------------------------------

interface FeatureFlagsCardProps {
  resolvedFlags: ResolvedAppointmentsFeatureFlags;
  rawFlags: VenueFeatureFlagsRaw;
  disabled?: boolean;
}

function FeatureFlagsCard({ resolvedFlags, rawFlags, disabled }: FeatureFlagsCardProps) {
  const { colors } = useTheme();
  const updateFlags = useUpdateFeatureFlags();
  // GET feature-flags carries the bookable `calendars` list AND the saved
  // any-available config (incl. calendar_order) — the venue bootstrap does not.
  const featureFlags = useFeatureFlags();
  const calendars = featureFlags.data?.calendars ?? EMPTY_CALENDARS;
  const savedConfig = featureFlags.data?.any_available_practitioner_config;
  // A live collective decides four of these for every venue in it (web collective booking settings
  // plan CBS-1): the host saves them for all, a member sees them read-only.
  const collective = featureFlags.data?.collective ?? null;
  const collectiveParams = collective ? collectiveSettingsParams(collective) : null;
  const memberReadOnly = Boolean(collective && !collective.is_host);
  const { refetch: refetchVenue } = useVenueContext();
  const question = useCollectiveChangeQuestion(collective);
  /** The calendar order asks once per visit: each up or down is its own save. */
  const orderConfirmed = useRef(false);
  const [localResolved, setLocalResolved] =
    useState<ResolvedAppointmentsFeatureFlags>(resolvedFlags);
  const [localRaw, setLocalRaw] = useState<VenueFeatureFlagsRaw>(rawFlags);
  const [waitlistMode, setWaitlistMode] = useState<WaitlistMode>(() =>
    waitlistModeFromRaw(rawFlags),
  );
  const [anyAvailableMode, setAnyAvailableMode] = useState<'priority' | 'random'>(
    () =>
      ((rawFlags as { any_available_practitioner_config?: { mode?: string } })
        .any_available_practitioner_config?.mode as 'priority' | 'random') ?? 'priority',
  );
  // Calendar priority order (array of calendar ids). Seeded from the saved order,
  // with new calendars appended and removed calendars dropped.
  const [order, setOrder] = useState<string[]>(() =>
    buildCalendarOrder(calendars, savedConfig?.calendar_order ?? []),
  );
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  // Resync if parent venue refreshes (e.g. after invalidate).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocalResolved(resolvedFlags);

    setLocalRaw(rawFlags);

    setWaitlistMode(waitlistModeFromRaw(rawFlags));
    const savedMode = (
      rawFlags as { any_available_practitioner_config?: { mode?: string } }
    ).any_available_practitioner_config?.mode;
    if (savedMode === 'priority' || savedMode === 'random') {

      setAnyAvailableMode(savedMode);
    }
  }, [resolvedFlags, rawFlags]);

  // Re-seed the priority order whenever the calendars list or saved order
  // changes (e.g. after a refetch following a save, or calendars added on web).
  const orderSyncKey = `${calendars.map((c) => c.id).join(',')}\u0000${(
    savedConfig?.calendar_order ?? []
  ).join(',')}`;
  const [appliedOrderSyncKey, setAppliedOrderSyncKey] = useState(orderSyncKey);
  if (orderSyncKey !== appliedOrderSyncKey) {
    setAppliedOrderSyncKey(orderSyncKey);
    setOrder(buildCalendarOrder(calendars, savedConfig?.calendar_order ?? []));
  }

  // Calendars in current priority order (drops ids not in the list).
  const orderedCalendars = (() => {
    const byId = new Map(calendars.map((c) => [c.id, c]));
    return order
      .map((id) => byId.get(id))
      .filter((c): c is FeatureFlagsCalendar => Boolean(c));
  })();

  async function persist(
    patch: VenueFeatureFlagsRaw,
    successMsg?: string,
    /** The flag this save switches off: the server answers 200 with it still on when ResNeo has forced it. */
    expectedOff?: AppointmentsFeatureFlagKey,
  ): Promise<boolean> {
    setError(null);
    setSavedMsg(null);
    // Optimistic local update
    const nextResolved = { ...localResolved };
    for (const k of Object.keys(patch)) {
      const v = (patch as Record<string, unknown>)[k];
      if (typeof v === 'boolean') {
        (nextResolved as Record<string, boolean>)[k] = v;
      }
    }
    setLocalResolved(nextResolved);
    setLocalRaw(patch);
    try {
      // A host's save names the collective settings' version it read (§21.3 item 6).
      const res = await updateFlags.mutateAsync(
        collective?.is_host && typeof collective.version === 'number'
          ? ({ ...patch, booking_settings_version: collective.version } as VenueFeatureFlagsRaw)
          : patch,
      );
      if (res.resolved) {
        setLocalResolved(res.resolved as ResolvedAppointmentsFeatureFlags);
      }
      if (res.raw) {
        setLocalRaw(res.raw);
        setWaitlistMode(waitlistModeFromRaw(res.raw));
      }
      // A flag ResNeo has forced on comes back ON from a successful save (web
      // `FeatureFlagsSection` compares the same way): the switch flips back,
      // so saying "Setting saved." was wrong.
      if (expectedOff && (res.resolved as Record<string, boolean> | undefined)?.[expectedOff]) {
        hapticWarning();
        setError(FORCED_ON_MESSAGE);
        return false;
      }
      hapticSuccess();
      setSavedMsg(successMsg ?? 'Setting saved.');
      return true;
    } catch (e) {
      hapticWarning();
      // Revert optimistic update on error
      setLocalResolved(resolvedFlags);
      setLocalRaw(rawFlags);
      if (isStaleCollectiveSave(e) && e instanceof ApiError) {
        // Someone else saved first: say so and read the current settings again.
        setError(e.message);
        void featureFlags.refetch();
        refetchVenue();
      } else if (e instanceof ApiError && e.message.includes('cannot be switched off')) {
        setError(FORCED_ON_MESSAGE);
      } else {
        setError(e instanceof Error ? e.message : 'Could not save feature flag.');
      }
      return false;
    }
  }

  function toggleFlag(key: AppointmentsFeatureFlagKey) {
    if (memberReadOnly && COLLECTIVE_FLAG_ROWS.has(key)) return;
    hapticTap();
    question.ask(() => applyToggle(key), Boolean(collectiveParams && COLLECTIVE_FLAG_ROWS.has(key)));
  }

  function applyToggle(key: AppointmentsFeatureFlagKey) {
    const forCollective = Boolean(collectiveParams && COLLECTIVE_FLAG_ROWS.has(key));
    const nextEnabled = !localResolved[key];
    const patch: VenueFeatureFlagsRaw = { ...localRaw };
    if (nextEnabled) {
      patch[key] = true;
      if (key === 'waitlist_v2') {
        (patch as Record<string, unknown>).waitlist_config = { mode: waitlistMode };
      }
      void persist(
        patch,
        key === 'waitlist_v2'
          ? forCollective && collectiveParams
            ? `Waitlist is on for ${collectiveParams.collective}. Each business can adjust email and SMS under More, Communications, Waitlist invite.`
            : 'Waitlist is on. Adjust email and SMS under More, Communications, Waitlist invite.'
          : forCollective && collectiveParams
            ? collectiveSettingsCopy.savedForCollective(collectiveParams)
            : 'Setting saved.',
      );
    } else {
      patch[key] = false;
      if (key === 'any_available_practitioner') {
        delete (patch as Record<string, unknown>).any_available_practitioner_config;
      }
      if (key === 'waitlist_v2') {
        delete (patch as Record<string, unknown>).waitlist_config;
      }
      void persist(
        patch,
        forCollective && collectiveParams ? collectiveSettingsCopy.savedForCollective(collectiveParams) : undefined,
        key,
      );
    }
  }

  function persistAnyAvailable(
    mode: 'priority' | 'random',
    calendarOrder: string[],
    successMsg?: string,
  ): Promise<boolean> {
    const patch: VenueFeatureFlagsRaw = {
      ...localRaw,
      any_available_practitioner: true,
      // Send the REAL ordered list of calendar ids. In random mode the order is
      // unused, but we keep it so a later switch back to priority is preserved.
      any_available_practitioner_config: { mode, calendar_order: calendarOrder },
    } as VenueFeatureFlagsRaw;
    return persist(
      patch,
      successMsg ?? (collectiveParams ? collectiveSettingsCopy.savedForCollective(collectiveParams) : undefined),
    );
  }

  function saveAnyAvailableMode(mode: 'priority' | 'random') {
    if (memberReadOnly) return;
    hapticTap();
    question.ask(() => {
      setAnyAvailableMode(mode);
      void persistAnyAvailable(mode, order);
    }, Boolean(collectiveParams));
  }

  /** Swap a calendar with its neighbour (-1 up / +1 down) and persist. */
  function moveCalendar(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= orderedCalendars.length || memberReadOnly) return;
    hapticTap();
    if (collectiveParams && !orderConfirmed.current) {
      question.ask(() => {
        orderConfirmed.current = true;
        moveCalendar(index, direction);
      }, true);
      return;
    }
    // orderedCalendars is the visible (filtered) order; rebuild `order` from it
    // so dropped ids stay dropped after the move.
    const prev = order;
    const ids = orderedCalendars.map((c) => c.id);
    const tmp = ids[index];
    ids[index] = ids[target];
    ids[target] = tmp;
    setOrder(ids);
    void persistAnyAvailable('priority', ids, 'Priority order saved.').then((ok) => {
      // Roll back the optimistic reorder if the save failed.
      if (!ok) setOrder(prev);
    });
  }

  function saveWaitlistMode(mode: WaitlistMode) {
    if (memberReadOnly) return;
    hapticTap();
    question.ask(() => applyWaitlistMode(mode), Boolean(collectiveParams));
  }

  function applyWaitlistMode(mode: WaitlistMode) {
    setWaitlistMode(mode);
    const patch: VenueFeatureFlagsRaw = {
      ...localRaw,
      waitlist_v2: true,
      waitlist_config: { mode },
    } as VenueFeatureFlagsRaw;
    void persist(patch, collectiveParams ? collectiveSettingsCopy.savedForCollective(collectiveParams) : undefined);
  }

  const isSaving = updateFlags.isPending;

  /** Avoid short gaps: 0 removes it (the server deletes the key at 0). */
  function saveMinBookingGap(minutes: MinBookingGapMinutes) {
    if (memberReadOnly) return;
    const saved = collectiveParams ? collectiveSettingsCopy.savedForCollective(collectiveParams) : undefined;
    question.ask(() => void persist({ ...localRaw, min_booking_gap: { minutes } }, saved), Boolean(collectiveParams));
  }

  return (
    <Card>
      <Text variant="label">Optional booking features</Text>
      <Text variant="caption" tone="muted" style={styles.cardCaption}>
        Optional tools that change how clients experience booking online.
      </Text>

      {error ? (
        <Text
          variant="bodySmall"
          tone="danger"
          accessibilityRole="alert"
          style={styles.statusMsg}
        >
          {error}
        </Text>
      ) : null}
      {savedMsg && !error ? (
        <Text variant="bodySmall" tone="success" style={styles.statusMsg}>
          {savedMsg}
        </Text>
      ) : null}

      <View style={[styles.flagList, { borderColor: colors.border }]}>
        {FLAG_META.map(({ key, title, description, webOnly }, idx) => {
          const enabled = Boolean(localResolved[key]);
          const isLast = idx === FLAG_META.length - 1;
          const byCollective = Boolean(collectiveParams && COLLECTIVE_FLAG_ROWS.has(key));
          const readOnly = byCollective && memberReadOnly;
          return (
            <View key={key}>
              <View
                style={[
                  styles.flagRow,
                  { borderColor: colors.border },
                  !isLast && styles.flagRowBorder,
                ]}
              >
                <View style={styles.settingText}>
                  <Text variant="bodyMedium">{title}</Text>
                  <Text variant="caption" tone="muted">
                    {description}
                  </Text>
                  {/* AP-2: a real button to the app's Class products screen. */}
                  {key === 'class_commerce_enabled' ? <OpenClassProductsLink /> : null}
                  {byCollective && collectiveParams ? (
                    <Text variant="caption" tone="brand" style={styles.webOnlyBadge}>
                      {readOnly
                        ? collectiveSettingsCopy.setByHost(collectiveParams)
                        : `For every business in ${collectiveParams.collective}`}
                    </Text>
                  ) : null}
                  {byCollective && collectiveParams ? <SeeAllCollectiveSettings /> : null}
                </View>
                <Switch
                  value={enabled}
                  onValueChange={() => toggleFlag(key)}
                  disabled={disabled || isSaving || webOnly || readOnly}
                  accessibilityLabel={title}
                  trackColor={{ true: colors.brand }}
                />
              </View>

              {/* any_available_practitioner sub-panel */}
              {key === 'any_available_practitioner' && enabled ? (
                <View style={[styles.subPanel, { borderColor: colors.border, backgroundColor: colors.surfaceSunken }]}>
                  <Text variant="label" style={styles.subPanelTitle}>
                    Who gets the booking?
                  </Text>
                  <Text variant="caption" tone="muted" style={{ marginBottom: spacing.sm }}>
                    When several calendars are free, choose how the slot is assigned.
                  </Text>
                  {(['priority', 'random'] as const).map((mode) => {
                    const modeLabels = {
                      priority: {
                        title: 'Priority order',
                        hint: 'First available calendar in your priority list gets the booking.',
                      },
                      random: {
                        title: 'Random',
                        hint: 'Assigned randomly across available calendars.',
                      },
                    };
                    return (
                      <RadioRow
                        key={mode}
                        label={modeLabels[mode].title}
                        hint={modeLabels[mode].hint}
                        selected={anyAvailableMode === mode}
                        onPress={() => saveAnyAvailableMode(mode)}
                        disabled={isSaving || readOnly}
                      />
                    );
                  })}

                  {/* Priority reorder list — only when mode = priority */}
                  {anyAvailableMode === 'priority' ? (
                    <View style={styles.priorityBlock}>
                      <Text
                        variant="caption"
                        tone="muted"
                        style={styles.priorityHeading}
                      >
                        CALENDAR PRIORITY
                      </Text>
                      <Text variant="caption" tone="muted">
                        Top of the list is checked first when a client picks a time.
                      </Text>

                      {featureFlags.isLoading ? (
                        <Text
                          variant="caption"
                          tone="muted"
                          style={styles.priorityNote}
                        >
                          Loading calendars…
                        </Text>
                      ) : orderedCalendars.length === 0 ? (
                        <Text
                          variant="caption"
                          tone="muted"
                          style={styles.priorityNote}
                        >
                          Add active calendars under Calendar availability before
                          setting a priority order.
                        </Text>
                      ) : (
                        <View style={styles.priorityList}>
                          {orderedCalendars.map((cal, index) => {
                            const isFirst = index === 0;
                            const isLastCal = index === orderedCalendars.length - 1;
                            return (
                              <View
                                key={cal.id}
                                style={[
                                  styles.priorityRow,
                                  {
                                    borderColor: colors.border,
                                    backgroundColor: colors.surfaceRaised,
                                  },
                                ]}
                              >
                                <Text
                                  variant="bodyMedium"
                                  numberOfLines={1}
                                  style={styles.priorityName}
                                >
                                  {index + 1}. {personAtBusiness(cal.name, cal.venue_name)}
                                </Text>
                                <View style={styles.priorityControls}>
                                  <IconButton
                                    icon={{
                                      ios: 'chevron.up',
                                      android: 'keyboard_arrow_up',
                                      web: 'keyboard_arrow_up',
                                    }}
                                    variant="bordered"
                                    size={36}
                                    iconSize={18}
                                    disabled={isSaving || isFirst || readOnly}
                                    onPress={() => moveCalendar(index, -1)}
                                    accessibilityLabel={`Move ${cal.name} up`}
                                  />
                                  <IconButton
                                    icon={{
                                      ios: 'chevron.down',
                                      android: 'keyboard_arrow_down',
                                      web: 'keyboard_arrow_down',
                                    }}
                                    variant="bordered"
                                    size={36}
                                    iconSize={18}
                                    disabled={isSaving || isLastCal || readOnly}
                                    onPress={() => moveCalendar(index, 1)}
                                    accessibilityLabel={`Move ${cal.name} down`}
                                  />
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* waitlist_v2 sub-panel */}
              {key === 'waitlist_v2' && enabled ? (
                <View style={[styles.subPanel, { borderColor: colors.border, backgroundColor: colors.surfaceSunken }]}>
                  <Text variant="label" style={styles.subPanelTitle}>
                    When a slot opens…
                  </Text>
                  {WAITLIST_MODES.map(({ mode, title: modeTitle, description: modeDesc }) => (
                    <RadioRow
                      key={mode}
                      label={modeTitle}
                      hint={modeDesc}
                      selected={waitlistMode === mode}
                      onPress={() => saveWaitlistMode(mode)}
                      disabled={isSaving || readOnly}
                    />
                  ))}
                  <Text variant="caption" tone="muted" style={styles.waitlistNote}>
                    Waitlist email and SMS templates are under More, Communications.
                  </Text>
                </View>
              ) : null}
            </View>
          );
        })}
        <MinBookingGapRow
          withTopBorder
          minutes={parseMinBookingGap(localRaw)}
          readOnly={Boolean(collectiveParams) && memberReadOnly}
          saving={isSaving}
          onChange={saveMinBookingGap}
          collectiveLine={
            collectiveParams &&
            (memberReadOnly ? collectiveSettingsCopy.setByHost(collectiveParams) : `For every business in ${collectiveParams.collective}`)
          }
          seeAll={collectiveParams ? <SeeAllCollectiveSettings /> : null}
        />
      </View>
      {question.sheet}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Small radio row used inside sub-panels
// ---------------------------------------------------------------------------

function RadioRow({
  label,
  hint,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  hint: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  // Pressable (not Button): the shared Button only renders its `label` prop and
  // ignores children, so the radio's title/hint must live in a plain Pressable.
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      style={({ pressed }) => [
        styles.radioRow,
        {
          borderColor: selected ? colors.brand : colors.border,
          backgroundColor: selected ? colors.brandSubtle : colors.surfaceRaised,
          opacity: disabled ? 0.6 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.radioInner} pointerEvents="none">
        <View
          style={[
            styles.radioCircle,
            {
              borderColor: selected ? colors.brand : colors.borderStrong,
              backgroundColor: selected ? colors.brand : 'transparent',
            },
          ]}
        />
        <View style={styles.settingText}>
          <Text variant="bodyMedium" color={selected ? colors.brand : colors.text}>
            {label}
          </Text>
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

/** A feature ResNeo has switched on for the venue: a save cannot turn it off. */
const FORCED_ON_MESSAGE =
  'This feature is turned on for your account by ResNeo and cannot be switched off. Contact support if you need it changed.';

export default function BookingSettingsScreen() {
  const { venue, isLoading, isError, refetch } = useVenueContext();
  const router = useRouter();
  const toast = useToast();
  const update = useUpdateVenue();
  const isAdmin = venue?.current_user_role === 'admin';
  const appointmentsPlan = isAppointmentsPlanTier(venue?.pricing_tier ?? null);
  const { colors } = useTheme();
  const openWeb = useOpenWebDashboard(toast.error);
  // The live collective this venue books under, if any (web collective booking settings plan §7.5).
  const featureFlagsQuery = useFeatureFlags();
  const collective = featureFlagsQuery.data?.collective ?? null;
  const collectiveParams = collective ? collectiveSettingsParams(collective) : null;
  const signInReadOnly = Boolean(collective && !collective.is_host);
  const signInQuestion = useCollectiveChangeQuestion(collective);

  // --- Booking models state (lazy initialiser, no render-phase side effects) ---
  const [models, setModels] = useState<BookingModel[]>(() => {
    if (!venue) return [];
    return venue.active_booking_models?.length
      ? [...venue.active_booking_models]
      : [venue.booking_model];
  });

  // Resync if venue.id changes (e.g. after auth refresh or navigation).
  useEffect(() => {
    if (!venue) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setModels(
      venue.active_booking_models?.length
        ? [...venue.active_booking_models]
        : [venue.booking_model],
    );
  }, [venue?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [requireLogin, setRequireLogin] = useState<boolean>(
    () => Boolean(venue?.require_account_login_for_bookings),
  );

  // Follows the venue's value when a read changes it, as after a "changed a moment ago" refusal
  // (web R1122-WORD, APP-2); it used to take it only when the screen opened.
  useEffect(() => {
    if (!venue) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRequireLogin(Boolean(venue.require_account_login_for_bookings));
  }, [venue?.id, venue?.require_account_login_for_bookings]); // eslint-disable-line react-hooks/exhaustive-deps

  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelsSaved, setModelsSaved] = useState(false);
  const [loginSaving, setLoginSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const originalModels: BookingModel[] = venue
    ? venue.active_booking_models?.length
      ? venue.active_booking_models
      : [venue.booking_model]
    : [];
  const hasModelChanges =
    JSON.stringify([...models].sort()) !== JSON.stringify([...originalModels].sort());
  // Only the booking types wait for Save here; every other switch saves as it is changed.
  const [modelsJustSaved, markModelsSaved] = useJustSaved(JSON.stringify([...models].sort()));
  const leaveGuard = useLeaveGuard({
    dirty: Boolean(venue) && isAdmin && models.length > 0 && hasModelChanges && !modelsJustSaved,
  });
  const insets = useSafeAreaInsets();
  const [barHeight, setBarHeight] = useState(0);

  const header = <Stack.Screen options={{ headerShown: true, title: 'Booking settings' }} />;

  if (isLoading || !venue) {
    return (
      <Screen padded={false}>
        {header}
        <ScreenWaiting failed={!venue && isError} onRetry={() => void refetch()} />
      </Screen>
    );
  }

  if (!isAdmin) {
    return (
      <Screen>
        {header}
        <ErrorState message="Booking settings can only be changed by business admins." />
      </Screen>
    );
  }

  // ---------------------------------------------------------------------------
  // Derived state
  // ---------------------------------------------------------------------------
  const primaryModel = venue.active_booking_models?.[0] ?? venue.booking_model;
  const primaryLabel = MODEL_LABELS[primaryModel] ?? primaryModel;

  // ---------------------------------------------------------------------------
  // Booking-model toggle
  // ---------------------------------------------------------------------------

  function toggleModel(model: BookingModel, enabled: boolean) {
    setModelsSaved(false);
    setModels((current) => {
      if (appointmentsPlan) {
        // Never allow deselecting the last active model.
        if (!enabled && current.length === 1) return current;
        return enabled ? [...current.filter((m) => m !== model), model] : current.filter((m) => m !== model);
      }
      const without = current.filter((m) => m !== model);
      return enabled ? [...without, model] : without;
    });
  }

  async function handleSaveModels() {
    if (!venue) return;
    setModelsError(null);
    setModelsSaved(false);
    const ordered = appointmentsPlan
      ? models
      : [primaryModel, ...models.filter((m) => m !== primaryModel)];
    try {
      await update.mutateAsync({ active_booking_models: ordered });
      hapticSuccess();
      markModelsSaved();
      setModelsSaved(true);
    } catch (e) {
      hapticWarning();
      // The server's own words, deliberately. PATCH /api/venue answers a blocked
      // toggle with `{ error: <prose> }` — it keeps the
      // BOOKING_MODEL_HAS_FUTURE_BOOKINGS code on the thrown error server-side and
      // never puts it on the wire, so the substring check that used to sit here
      // never matched and this fallback was always the live path.
      //
      // That is now the better path: the guard tallies every match before
      // reporting, so the message names the model, the count and the next
      // booking ("Appointments cannot be turned off yet. You have 12 upcoming
      // bookings of that type, the next on Thu 13 Aug 2026 at 9:30am."). Do not
      // re-add a special case here — any local copy is vaguer than what arrives.
      setModelsError(e instanceof ApiError ? e.message : 'Could not save what you offer.');
      // The server kept the previous models, so the switches show that state again rather
      // than the change that was not saved (web CER-8, 2026-09-21).
      setModels([...originalModels]);
    }
  }

  // ---------------------------------------------------------------------------
  // Require login autosave (immediate, matching web behaviour)
  // ---------------------------------------------------------------------------

  function handleRequireLoginChange(value: boolean) {
    if (signInReadOnly) return;
    hapticTap();
    signInQuestion.ask(() => void saveRequireLogin(value), Boolean(collective));
  }

  async function saveRequireLogin(value: boolean) {
    setRequireLogin(value);
    setLoginSaving(true);
    try {
      await update.mutateAsync({
        require_account_login_for_bookings: value,
        // A host's save names the collective settings' version it read (§21.3 item 6).
        ...(collective?.is_host && typeof collective.version === 'number'
          ? { booking_settings_version: collective.version }
          : {}),
      });
      hapticSuccess();
      if (collectiveParams) toast.success(collectiveSettingsCopy.savedForCollective(collectiveParams));
    } catch (e) {
      hapticWarning();
      // Revert on error
      setRequireLogin(!value);
      if (isStaleCollectiveSave(e)) {
        // Someone else saved first: read the current setting again.
        void featureFlagsQuery.refetch();
        refetch();
      }
      toast.error(
        e instanceof ApiError ? e.message : 'Could not update client sign-in requirement.',
      );
    } finally {
      setLoginSaving(false);
    }
  }

  // ---------------------------------------------------------------------------
  // "Manage →" navigation per model
  // ---------------------------------------------------------------------------

  function handleManageModel(item: (typeof APPOINTMENTS_PLAN_MODELS)[number]) {
    hapticTap();
    if (item.appRoute) {
      router.push(item.appRoute as Parameters<typeof router.push>[0]);
    } else {
      // Opens signed in (AP-8), naming this venue (`?site=`, web roles plan §6.2b).
      openWeb(item.webPath);
    }
  }

  // ---------------------------------------------------------------------------
  // Render booking model list
  // ---------------------------------------------------------------------------

  const renderBookingModels = () => {
    if (appointmentsPlan) {
      // All four models are peers — none is pinned read-only.
      return (
        <Card>
          <Text variant="label">What you offer</Text>
          <Text variant="caption" tone="muted" style={styles.cardCaption}>
            Your Appointments plan includes appointments, classes, events and resources. Turn on
            the ones clients can book with you.
          </Text>
          <View style={styles.section}>
            {APPOINTMENTS_PLAN_MODELS.map((row, idx) => {
              const active = models.includes(row.model);
              const isLast = idx === APPOINTMENTS_PLAN_MODELS.length - 1;
              return (
                <View key={row.model}>
                  <View style={styles.settingRow}>
                    <View style={styles.settingText}>
                      <Text variant="bodyMedium">{row.label}</Text>
                      <Text variant="caption" tone="muted">
                        {row.hint}
                      </Text>
                    </View>
                    <View style={styles.rowActions}>
                      {active ? (
                        <Button
                          label="Manage"
                          variant="ghost"
                          size="sm"
                          haptic={false}
                          onPress={() => handleManageModel(row)}
                          style={styles.manageBtn}
                        />
                      ) : null}
                      <Switch
                        value={active}
                        onValueChange={(v) => toggleModel(row.model, v)}
                        accessibilityLabel={`Enable ${row.label}`}
                        trackColor={{ true: colors.brand }}
                        // Must keep at least one model active; a collective needs appointments (BM-02).
                        disabled={(active && models.length === 1) || (Boolean(collective) && row.model === 'unified_scheduling')}
                      />
                    </View>
                  </View>
                  {!isLast ? (
                    <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
                  ) : null}
                </View>
              );
            })}
          </View>

          {modelsError ? (
            <Text
              variant="bodySmall"
              tone="danger"
              accessibilityRole="alert"
              style={{ marginTop: spacing.sm }}
            >
              {modelsError}
            </Text>
          ) : null}
          {modelsSaved && !hasModelChanges ? (
            <Text variant="bodySmall" tone="success" style={{ marginTop: spacing.sm }}>
              Saved.
            </Text>
          ) : null}
        </Card>
      );
    }

    // Non-Appointments-plan: primary is read-only, secondaries are toggleable.
    return (
      <>
        <Card>
          <View style={styles.primaryRow}>
            <View style={styles.settingText}>
              <Text variant="label">Primary booking type</Text>
              <Text variant="caption" tone="muted">
                Set by your plan. To change it, contact support.
              </Text>
            </View>
            <Badge label={primaryLabel} tone="brand" />
          </View>
        </Card>

        <Card>
          <Text variant="label">Also offer on your booking page</Text>
          <Text variant="caption" tone="muted" style={styles.cardCaption}>
            Switching a type on adds it to your public booking page. Set up what you offer in
            Classes, Events or Resources, on the More tab.
          </Text>
          <View style={styles.section}>
            {SECONDARY_MODELS.filter((row) => row.model !== primaryModel).map((row, idx, arr) => (
              <SettingRow
                key={row.model}
                label={row.label}
                hint={row.hint}
                value={models.includes(row.model)}
                onValueChange={(v) => toggleModel(row.model, v)}
                isLast={idx === arr.length - 1}
              />
            ))}
          </View>

          {modelsError ? (
            <Text
              variant="bodySmall"
              tone="danger"
              accessibilityRole="alert"
              style={{ marginTop: spacing.sm }}
            >
              {modelsError}
            </Text>
          ) : null}
          {modelsSaved && !hasModelChanges ? (
            <Text variant="bodySmall" tone="success" style={{ marginTop: spacing.sm }}>
              Saved.
            </Text>
          ) : null}
        </Card>
      </>
    );
  };

  // ---------------------------------------------------------------------------
  // Feature flags: only on Appointments-plan venues
  // ---------------------------------------------------------------------------
  const resolvedFlags = venue.feature_flags?.resolved as ResolvedAppointmentsFeatureFlags | undefined;
  const rawFlags = venue.feature_flags?.raw as VenueFeatureFlagsRaw | undefined;

  return (
    <Screen scroll={false} padded={false} bottomInset={false}>
      {header}
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: spacing.base + (hasModelChanges ? barHeight : insets.bottom) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              refetch();
              setRefreshing(false);
            }}
            tintColor={colors.brand}
          />
        }>
        {collective && collectiveParams ? (
          <Card>
            <Text variant="bodyMedium">
              {collective.is_host
                ? collectiveSettingsCopy.hostBanner(collectiveParams)
                : collectiveSettingsCopy.memberBanner(collectiveParams)}
            </Text>
            <Text variant="caption" tone="muted" style={{ marginTop: spacing.xs }}>
              {collectiveSettingsCopy.ownKept(collectiveParams)}
            </Text>
          </Card>
        ) : null}

        {renderBookingModels()}
        {collective && appointmentsPlan ? (
          <Text variant="caption" tone="muted">
            {collectiveSettingsCopy.appointmentsLocked(venue.name ?? 'your business')}
          </Text>
        ) : null}

        <Card>
          <Text variant="label">Client accounts</Text>
          <SettingRow
            label="Require sign-in to book"
            hint={
              collectiveParams
                ? `Clients must verify their email before completing an online booking. ${
                    signInReadOnly
                      ? collectiveSettingsCopy.setByHost(collectiveParams)
                      : `For every business in ${collectiveParams.collective}.`
                  }`
                : 'Clients must verify their email before completing an online booking.'
            }
            value={requireLogin}
            onValueChange={(v) => handleRequireLoginChange(v)}
            disabled={loginSaving || signInReadOnly}
            isLast
          />
          {collectiveParams ? <SeeAllCollectiveSettings /> : null}
          {signInQuestion.sheet}
        </Card>

        {/* Close your booking page (web Settings, Booking settings, 14 Dec 2026): for a business that
            books every appointment itself. Refused while live in a collective. */}
        <BookingPageClosedCard
          closed={venue.booking_page_closed === true}
          inLiveCollective={Boolean(collective)}
          selfRescheduleOn={resolvedFlags?.guest_self_reschedule === true}
        />

        {/* Payments at your venue (the web's group of the same name, Appointments plans only):
            Card payments in person, the card reader, Tap to Pay on iPhone and the Checkout
            switch. Moved here from More (owner, 2026-10-15). */}
        {appointmentsPlan && collectiveParams ? (
          <Text variant="caption" tone="muted">
            {collectiveSettingsCopy.perVenuePayments(collectiveParams)}
          </Text>
        ) : null}
        {appointmentsPlan ? <BookingSettingsPayments /> : null}

        {appointmentsPlan && resolvedFlags && rawFlags ? (
          <FeatureFlagsCard
            resolvedFlags={resolvedFlags}
            rawFlags={rawFlags}
            disabled={false}
          />
        ) : null}

        {/* Treatment records (web plan TR3): its own switch, with an acknowledgement to switch on.
            Shown only when the server resolves the key, so a server without the feature (an older
            deployment) never offers a switch that cannot work. */}
        {appointmentsPlan && resolvedFlags?.treatment_records_enabled !== undefined ? (
          <TreatmentRecordsSwitchCard
            enabled={resolvedFlags?.treatment_records_enabled === true}
            onChanged={() => void refetch()}
          />
        ) : null}

        <View style={styles.spacer} />
      </ScrollView>
      <StickySaveBar
        hasChanges={hasModelChanges}
        isSaving={update.isPending && !loginSaving}
        label={appointmentsPlan ? 'Save what you offer' : 'Save changes'}
        onSave={() => void handleSaveModels()}
        onHeight={setBarHeight}
      />
      {leaveGuard.dialog}
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  seeAll: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  content: {
    padding: spacing.base,
    gap: spacing.base,
  },
  cardCaption: {
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  primaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
  },
  section: {
    gap: 0,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  settingText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  manageBtn: {
    paddingHorizontal: spacing.sm,
    minHeight: 36,
  },
  statusMsg: {
    marginTop: spacing.sm,
  },
  flagList: {
    marginTop: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  flagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    minHeight: 44,
  },
  flagRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  webOnlyBadge: {
    marginTop: 2,
  },
  subPanel: {
    margin: spacing.sm,
    marginTop: 0,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
  subPanelTitle: {
    marginBottom: spacing.xs,
  },
  waitlistNote: {
    marginTop: spacing.xs,
  },
  radioRow: {
    alignSelf: 'stretch',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    marginBottom: spacing.xs,
    borderRadius: radius.sm,
    minHeight: 44,
    justifyContent: 'flex-start',
  },
  radioInner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    flex: 1,
  },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    marginTop: 2,
  },
  priorityBlock: {
    marginTop: spacing.sm,
    gap: 2,
  },
  priorityHeading: {
    letterSpacing: 0.5,
  },
  priorityNote: {
    marginTop: spacing.xs,
  },
  priorityList: {
    marginTop: spacing.xs,
    gap: spacing.xs,
  },
  priorityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingLeft: spacing.sm,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
  },
  priorityName: {
    flex: 1,
    minWidth: 0,
  },
  priorityControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  spacer: {
    height: spacing.xl,
  },
});
