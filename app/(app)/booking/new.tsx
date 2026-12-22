import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { BookingFormShellProvider, type BookingFormReport } from '@/components/booking-wizard/booking-form-shell';
import { ClassBookingFlow } from '@/components/booking-wizard/ClassBookingFlow';
import { EventBookingFlow } from '@/components/booking-wizard/EventBookingFlow';
import { ResourceBookingFlow } from '@/components/booking-wizard/ResourceBookingFlow';
import { ServiceBookingFlow } from '@/components/booking-wizard/ServiceBookingFlow';
import { BookingTypeTabs, type BookingFlowType } from '@/components/booking-wizard/BookingTypeTabs';
import { useLeaveGuard } from '@/components/ui/DiscardGuard';
import { EmptyState } from '@/components/ui/EmptyState';
import { IconButton } from '@/components/ui/IconButton';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { BillingLockNotice } from '@/components/billing/BillingLockNotice';
import { ANALYTICS_EVENTS, track } from '@/lib/analytics';
import { markCrossVenueRebookCreated } from '@/lib/calendar/cross-venue-rebook';
import { useBookingFormVenue } from '@/lib/queries/useBookingFormVenue';
import { LinkedVenueContext, useLinkedVenueContext } from '@/providers/LinkedVenueProvider';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';

const APPOINTMENT_PLAN_TIERS = new Set(['appointments', 'light', 'plus']);
const APPOINTMENT_MODELS = ['practitioner_appointment', 'unified_scheduling'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Tier- or model-based appointment exposure (matches the old screen's gate). */
function isAppointmentVenue(
  pricingTier: string | null | undefined,
  bookingModel: string | null | undefined,
): boolean {
  const tier = (pricingTier ?? '').toLowerCase().trim();
  if (APPOINTMENT_PLAN_TIERS.has(tier)) return true;
  if (bookingModel && APPOINTMENT_MODELS.includes(bookingModel)) return true;
  return false;
}

function modelToTab(model: string | null | undefined): BookingFlowType {
  switch (model) {
    case 'class_session':
      return 'class';
    case 'event_ticket':
      return 'event';
    case 'resource_booking':
      return 'resource';
    default:
      return 'service';
  }
}

const VALID_TYPE_PARAMS: BookingFlowType[] = ['service', 'class', 'event', 'resource'];

/**
 * New-booking screen. Renders the SAME multi-model wizard for the staff's own
 * venue and for a linked ("owner") venue — mirroring the web staff booking
 * surface (`StaffSurfaceBookingStack` + `linkedOwnerVenueId`).
 *
 * A linked venue is targeted via the `ownerVenueId` route param (e.g. the
 * "New booking" button on a linked calendar), which overrides the linked-venue
 * context for this screen's subtree only — so the catalog, availability, tabs
 * and create call all scope to that venue without disturbing the global
 * selection. Falls back to the active linked context when no param is given.
 */
export default function NewBookingScreen() {
  const linked = useLinkedVenueContext();
  const { ownerVenueId: ownerVenueIdParam, ownerVenueName: ownerVenueNameParam } =
    useLocalSearchParams<{ ownerVenueId?: string; ownerVenueName?: string }>();

  const paramOwnerId =
    typeof ownerVenueIdParam === 'string' && UUID_RE.test(ownerVenueIdParam)
      ? ownerVenueIdParam
      : null;
  const targetOwnerId = paramOwnerId ?? linked.ownerVenueId;
  const targetOwnerName = paramOwnerId
    ? typeof ownerVenueNameParam === 'string'
      ? ownerVenueNameParam
      : null
    : linked.ownerVenueName;

  // Scope the linked context to the targeted venue for this screen only. The
  // global provider higher up still owns persistence/sign-out; this just shadows
  // `ownerVenueId` for the form (and every hook it calls). The calendar tab's
  // picked calendar belongs to the tab's own venue, so a targeted venue drops it.
  const overridden = useMemo(
    () => ({
      ...linked,
      ownerVenueId: targetOwnerId,
      ownerVenueName: targetOwnerName,
      ownerPractitionerId: paramOwnerId ? null : linked.ownerPractitionerId,
    }),
    [linked, targetOwnerId, targetOwnerName, paramOwnerId],
  );

  return (
    <LinkedVenueContext.Provider value={overridden}>
      <NewBookingForm />
    </LinkedVenueContext.Provider>
  );
}

function NewBookingForm() {
  const router = useRouter();
  const form = useBookingFormVenue();
  const linked = useLinkedVenueContext();
  const { venue: ownVenue } = useVenueContext();
  const {
    type: typeParam,
    tab: tabParam,
    practitionerId: practitionerIdParam,
    time: timeParam,
    intent: intentParam,
  } = useLocalSearchParams<{
    type?: string;
    tab?: string;
    practitionerId?: string;
    time?: string;
    intent?: string;
  }>();

  // Funnel entry — fire once when the booking screen opens, regardless of tab.
  useEffect(() => {
    track(ANALYTICS_EVENTS.createBookingStarted);
  }, []);

  // Reset-to-start: re-entering the booking screen (focus) bumps a token that
  // keys the flow subtree, remounting it so stale wizard state never persists
  // across opens (web parity: `resetToStart`/`resetKey` on nav reselect). Skip
  // the very first focus so the initial mount isn't double-remounted.
  const [resetKey, setResetKey] = useState(0);
  const firstFocusRef = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        return;
      }
      setResetKey((k) => k + 1);
    }, []),
  );

  // The tabs to show, derived from the effective venue's enabled booking models
  // (own venue, or the linked venue's resolved mode).
  //
  // A live collective books appointments for the collective, but its profile
  // carries no other models: classes, events and resources keep this venue's
  // own tabs, as on the web (`StaffSurfaceBookingStack` falls back to the
  // venue's own models when the linked profile is a collective).
  const ownVenueModels = useMemo(
    () => [
      ...(ownVenue?.active_booking_models ?? []),
      ...(ownVenue?.enabled_models ?? []),
      ...(ownVenue?.booking_model ? [ownVenue.booking_model] : []),
    ],
    [ownVenue],
  );
  const tabs = useMemo<BookingFlowType[]>(() => {
    if (!form.venueId) return [];
    const enabled = new Set<string>(
      form.isCollective
        ? ownVenueModels
        : [...form.enabledModels, ...(form.bookingModel ? [form.bookingModel] : [])],
    );
    // Order mirrors the web staff booking surface (Appointments → Class → Event → Resource).
    const out: BookingFlowType[] = [];
    if (
      form.isCollective ||
      isAppointmentVenue(form.pricingTier, form.bookingModel) ||
      enabled.has('unified_scheduling') ||
      enabled.has('practitioner_appointment')
    ) {
      out.push('service');
    }
    if (enabled.has('class_session')) out.push('class');
    if (enabled.has('event_ticket')) out.push('event');
    if (enabled.has('resource_booking')) out.push('resource');
    return out;
  }, [form.venueId, form.isCollective, ownVenueModels, form.enabledModels, form.bookingModel, form.pricingTier]);

  // Resources stay the venue's own inside a collective (web: "Tables and
  // resources stay the venue's own"), so that flow runs with no linked venue.
  const ownVenueScope = useMemo(
    () => ({ ...linked, ownerVenueId: null, ownerVenueName: null, ownerPractitionerId: null }),
    [linked],
  );

  // The user's explicit tab choice (null until they tap a tab).
  const [activeTab, setActiveTab] = useState<BookingFlowType | null>(null);

  // The tab to render: the user's choice when still valid, else a sensible
  // default — `?tab=` / `?type=`, an appointment deep-link (calendar tap /
  // walk-in intent) → Appointments, else the venue's primary model. `?tab=` is
  // the persisted/shareable param (web parity); `?type=` is the legacy prefill.
  const resolvedTab = useMemo<BookingFlowType | null>(() => {
    if (tabs.length === 0) return null;
    if (activeTab && tabs.includes(activeTab)) return activeTab;

    const tabFromParam =
      typeof tabParam === 'string' && VALID_TYPE_PARAMS.includes(tabParam as BookingFlowType)
        ? (tabParam as BookingFlowType)
        : null;
    if (tabFromParam && tabs.includes(tabFromParam)) return tabFromParam;

    const fromParam =
      typeof typeParam === 'string' && VALID_TYPE_PARAMS.includes(typeParam as BookingFlowType)
        ? (typeParam as BookingFlowType)
        : null;
    if (fromParam && tabs.includes(fromParam)) return fromParam;

    const appointmentDeepLink = Boolean(practitionerIdParam || timeParam || intentParam);
    if (appointmentDeepLink && tabs.includes('service')) return 'service';

    const primaryTab = modelToTab(form.bookingModel);
    return tabs.includes(primaryTab) ? primaryTab : tabs[0]!;
  }, [tabs, activeTab, tabParam, typeParam, practitionerIdParam, timeParam, intentParam, form.bookingModel]);

  // Sync the active tab to the URL so it persists across re-opens and is
  // shareable (web parity: `router.replace ?tab=`). `setParams` doesn't push a
  // history entry, so Back still leaves the screen rather than cycling tabs.
  const handleTabChange = useCallback(
    (next: BookingFlowType) => {
      setActiveTab(next);
      router.setParams({ tab: next });
    },
    [router],
  );

  /**
   * Leaving with a half-made booking asks first (UX audit AD-1): the X, the iPhone swipe down and
   * Android Back from the first page. The flow says whether there is one, and takes Android Back
   * itself while it has a page to go back to. Once the booking is made there is nothing to lose.
   */
  const [started, setStarted] = useState(false);
  const [made, setMade] = useState(false);
  const [creating, setCreating] = useState(false);
  const pageBack = useRef<(() => void) | null>(null);
  const guard = useLeaveGuard({
    dirty: started && !made,
    ...(creating
      ? {
          title: 'Still creating this booking',
          message: 'If you leave now, check the calendar before you book it again. It may still be made.',
          discardLabel: 'Leave anyway',
          keepLabel: 'Wait',
        }
      : {
          title: 'Discard this booking?',
          message: "It hasn't been created yet.",
          discardLabel: 'Discard booking',
        }),
  });
  const report = useCallback((next: BookingFormReport) => {
    pageBack.current = next.back;
    setStarted(next.started);
  }, []);
  const madeRef = useRef(false);
  const markMade = useCallback((next: boolean) => {
    madeRef.current = next;
    setMade(next);
    // However they leave (Done, View booking, the X), the calendar knows the booking was made.
    if (next) markCrossVenueRebookCreated();
  }, []);
  const creatingRef = useRef(false);
  const markCreating = useCallback((next: boolean) => {
    creatingRef.current = next;
    setCreating(next);
  }, []);
  const shell = useMemo(
    () => ({ report, setMade: markMade, creating, setCreating: markCreating, close: () => router.back() }),
    [report, markMade, creating, markCreating, router],
  );
  useFocusEffect(
    useCallback(() => {
      const listener = BackHandler.addEventListener('hardwareBackPress', () => {
        // The confirmation is the end of the form: Back closes it, never reopens the filled-in page.
        if (madeRef.current || !pageBack.current) return false;
        // Sent and not answered yet: a page back would lose the answer.
        if (creatingRef.current) return true;
        pageBack.current();
        return true;
      });
      return () => listener.remove();
    }, []),
  );

  const handleCreated = (bookingId: string) => {
    // A cross-account move that came through the calendar (web #190): the
    // calendar tab offers to cancel the original when it is next in focus.
    markCrossVenueRebookCreated();
    guard.leave(() => router.replace(`/booking/${bookingId}` as Href));
  };

  // Own venue still loading, or the linked venue's profile still fetching.
  if (form.isLoading) {
    return (
      <Screen>
        <LoadingState message="Loading business…" />
      </Screen>
    );
  }

  // The link does not grant create permission (server returns 403 from the
  // linked venue-profile). Mirrors the web copy.
  if (form.isForbidden) {
    return (
      <Screen>
        <ErrorState
          message={`This link does not allow creating bookings${
            form.venueName ? ` in ${form.venueName}` : ''
          }.`}
        />
      </Screen>
    );
  }

  if (form.error) {
    return (
      <Screen>
        <ErrorState message={form.error} />
      </Screen>
    );
  }

  if (!form.venueId) {
    return (
      <Screen>
        <ErrorState message="Business details are not available yet." />
      </Screen>
    );
  }

  // No bookable models enabled — guide the user to turn one on in Settings.
  if (tabs.length === 0) {
    return (
      <Screen>
        <EmptyState
          title="No booking types enabled"
          message="Enable Appointments, Classes, Events or Resources for this business to start taking bookings."
        />
      </Screen>
    );
  }

  // tabs is non-empty here, so resolvedTab is always set; fall back defensively.
  const tab: BookingFlowType = resolvedTab ?? tabs[0]!;

  // Booking for a live venue collective (web 2026-09-04): say so, and that every member's calendars
  // and the combined services are on offer. The booking lands in the owning venue.
  const collectiveNote = form.isCollective ? (
    <Text variant="caption" tone="muted">
      {tab === 'service'
        ? `Booking for ${form.venueName ?? 'the collective'}: every business's calendars and the services you share.`
        : tab === 'resource'
          ? `Resources are booked with ${ownVenue?.name ?? 'your own business'}, not the collective.`
          : `Booking for ${form.venueName ?? 'the collective'}: your own ${tab === 'class' ? 'classes' : 'events'}, and the ones the other businesses list on the shared booking page, each booked with the business that runs it.`}
    </Text>
  ) : null;

  return (
    <Screen>
      <View style={styles.container}>
        {/* With one thing to book there are no tabs, so the note sits beside the way out. */}
        {collectiveNote && tabs.length > 1 ? <View style={styles.collectiveNote}>{collectiveNote}</View> : null}
        {/* The bill has paused changes: say so before the form is filled in, not at Book (AS-12). */}
        <BillingLockNotice style={styles.billingNotice} />
        {/* The route's own chrome, one line: what to book, and the way out. */}
        <View style={styles.chrome}>
          <View style={styles.chromeTabs}>
            {tabs.length > 1 ? (
              <BookingTypeTabs tabs={tabs} active={tab} onChange={(next) => (creating ? undefined : handleTabChange(next))} />
            ) : collectiveNote}
          </View>
          <IconButton
            icon={{ ios: 'xmark', android: 'close', web: 'close' }}
            accessibilityLabel="Close"
            iconSize={22}
            onPress={() => router.back()}
          />
        </View>
        {/* Key on the tab + reset token: switching tabs or re-entering the
            screen remounts the flow so each starts from a clean step 1.

            NO bottom inset here. This used to add `insets.bottom`, on the
            reasoning that `Screen` "only insets the top (edges={['top']})" —
            true of the SafeAreaView EDGES, but `Screen` reserves the bottom
            safe area separately through its `bottomInset` prop, which defaults
            to on. So the home-indicator strip was reserved twice, leaving a
            dead band of background below every step (~34pt on an iPhone) that
            pushed each step's "Continue" toward or past the fold. */}
        <BookingFormShellProvider value={shell}>
        <View key={`${tab}-${resetKey}`} style={styles.flow}>
          {tab === 'service' ? <ServiceBookingFlow onCreated={handleCreated} /> : null}
          {tab === 'class' ? <ClassBookingFlow onCreated={handleCreated} /> : null}
          {tab === 'event' ? <EventBookingFlow onCreated={handleCreated} /> : null}
          {tab === 'resource' ? (
            form.isCollective ? (
              <LinkedVenueContext.Provider value={ownVenueScope}>
                <ResourceBookingFlow onCreated={handleCreated} />
              </LinkedVenueContext.Provider>
            ) : (
              <ResourceBookingFlow onCreated={handleCreated} />
            )
          ) : null}
        </View>
        </BookingFormShellProvider>
      </View>
      {guard.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  billingNotice: { marginHorizontal: spacing.base, marginTop: spacing.sm },
  collectiveNote: {
    paddingBottom: spacing.sm,
  },
  chrome: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  chromeTabs: {
    flex: 1,
    minWidth: 0,
  },
  flow: {
    flex: 1,
  },
});
