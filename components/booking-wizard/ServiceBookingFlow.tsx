import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AddonsStep } from '@/components/booking-wizard/AddonsStep';
import { useReportBookingForm } from '@/components/booking-wizard/booking-form-shell';
import { BookingSlotBar, DroppedSlotLine, OtherSlotChoices } from '@/components/booking-wizard/BookingSlotBar';
import {
  ChainOptionsStep,
  nextChainCursor,
  type ChainCursor,
  type ChainExtra,
} from '@/components/booking-wizard/ChainOptionsStep';
import { ConfirmExtras } from '@/components/booking-wizard/ConfirmExtras';
import { ConfirmStep } from '@/components/booking-wizard/ConfirmStep';
import { BookingWizardHeader } from '@/components/booking-wizard/BookingWizardHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { Text } from '@/components/ui/Text';
import { GroupBookingFlow } from '@/components/booking-wizard/GroupBookingFlow';
import { GuestDetailsForm, type GuestDetails, type GuestFormHandle } from '@/components/booking-wizard/GuestDetailsForm';
import { MonthDatePicker } from '@/components/booking-wizard/MonthDatePicker';
import { MultiServiceReviewStep } from '@/components/booking-wizard/MultiServiceReviewStep';
import { anyAvailableAsAssigned, optionForPractitioner, PractitionerStep } from '@/components/booking-wizard/PractitionerStep';
import { useVisitPeopleChoices } from '@/components/booking-wizard/useVisitPeopleChoices';
import { VisitPeopleStep } from '@/components/booking-wizard/VisitPeopleStep';
import {
  choicesAsPersonChoices,
  leadingSamePersonCount,
  offersService,
  personFitsBusinesses,
  pruneLaterChoices,
  visitPersonMode,
  type StoredPersonChoice,
} from '@/lib/booking/visit-people';
import { nextVisitPerson } from '@/lib/booking/next-visit-person';
import {
  layVisitSegments,
  segmentsFromVisitPlan,
  visitBusinessParts,
  type VisitPlanAsk,
} from '@/lib/booking/visit-plan';
import { chainAvailabilityPath } from '@/lib/queries/useChainAvailability';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { dedupeCatalogServices, ServicePickerStep } from '@/components/booking-wizard/ServicePickerStep';
import { FollowOnFlowStep } from '@/components/booking-wizard/FollowOnFlowStep';
import { OverrideCheckStep, SlotCheckStep } from '@/components/booking-wizard/SlotCheckStep';
import { StaffPickerStep } from '@/components/booking-wizard/StaffPickerStep';
import { TimeSlotStep, venueLocalTime } from '@/components/booking-wizard/TimeSlotStep';
import { AvailabilityOverrideToggle } from '@/components/booking-wizard/AvailabilityOverrideControls';
import { OverrideTimeStep } from '@/components/booking-wizard/OverrideTimeStep';
import {
  AVAILABILITY_OVERRIDE_PAST_DATE_ERROR,
  chainCheckBodies,
  chainNoLongerFitsMessage,
  overrideDryRunBodies,
  prefixOverrideWarnings,
} from '@/lib/booking/availability-override';
import { segmentCustomDurationMinutes } from '@/lib/booking/multi-service-chain';
import { buildVisitChain, visitAskLength } from '@/lib/booking/build-visit-chain';
import { followOnSuggestion, followOnVisit } from '@/lib/booking/follow-on-visit';
import { blockingWarnings, walkInLine as walkInLineFor, type SlotCheckAnswer } from '@/lib/booking/free-now';
import { useWalkInNow, type WalkInFound } from '@/components/booking-wizard/useWalkInNow';
import { WalkInPersonStep } from '@/components/booking-wizard/WalkInPersonStep';
import { useValidateAppointmentSlot } from '@/lib/queries/useValidateAppointmentSlot';
import { VariantStep } from '@/components/booking-wizard/VariantStep';
import { WizardStepIndicator } from '@/components/booking-wizard/WizardStepIndicator';
import { Button } from '@/components/ui/Button';
import { ANALYTICS_EVENTS, track } from '@/lib/analytics';
import { ApiError, apiFetch } from '@/lib/api/client';
import { minutesToTime } from '@/lib/booking/booking-format';
import {
  resolveAppointmentFlowOrdering,
  type AppointmentFlowOrdering,
} from '@/lib/booking/appointment-flow-order';
import {
  type MultiServiceSegment,
  recomputeMultiServiceChain,
} from '@/lib/booking/multi-service-chain';
import { chainSpanMinutes, MAX_SERVICES_PER_VISIT, type ServiceChainSegmentParam } from '@/lib/booking/service-chain';
import { NO_STAFF_CALENDAR_NOTICE, staffCalendarNotice, staffVisitNotice } from '@/lib/booking/staff-calendar-notice';
import {
  APPOINTMENT_WIZARD_PHASES,
  appointmentWizardPhase,
} from '@/lib/booking/appointment-wizard-phase';
import { useAppointmentCatalog } from '@/lib/queries/useAppointmentCatalog';
import { useBookingQuote } from '@/lib/queries/useBookingQuote';
import { applyQuoteToSegments, visitQuoteItems, type BookingQuoteRequest } from '@/lib/booking/booking-quote';
import { defaultPhoneCountryForVenueCurrency } from '@/lib/phone/e164';
import { useBookingFormVenue } from '@/lib/queries/useBookingFormVenue';
import { calendarDateInTimeZone } from '@/lib/queries/useBookingsList';
import { useGuestDetail } from '@/lib/queries/useGuestDetail';
import { useMonthAvailability } from '@/lib/queries/useMonthAvailability';
import { useVisitMonthFilter } from '@/lib/queries/useVisitMonthFilter';
import { useManagedServices } from '@/lib/queries/useServicesManage';
import {
  readAndClearRebookBootstrap,
  resetRebookBootstrapGuard,
} from '@/lib/rebook-bootstrap';
import { useLinkedVenueContext } from '@/providers/LinkedVenueProvider';
import { useDiaryScope } from '@/providers/ViewerAccessProvider';
import { catalogForDiary, ROLES_COPY } from '@/lib/roles/roles';
import { spacing } from '@/theme/index';
import type { AppointmentAvailabilityResponse, AppointmentSlot } from '@/types/appointment-availability';
import {
  ANY_AVAILABLE_PRACTITIONER_ID,
  type AppointmentCatalogPractitioner,
  type AppointmentCatalogVariant,
  type AppointmentServiceOption,
} from '@/types/appointment-catalog';

type StepKey =
  | 'staff_pick'
  | 'service'
  | 'follow_on'
  | 'practitioner'
  | 'visit_people'
  | 'variant'
  | 'addons'
  | 'chain_options'
  | 'date'
  | 'time'
  | 'slot_check'
  | 'start_now'
  | 'multi_service'
  | 'confirm';

/** Staff-first: who the booking is with, chosen before any service. */
type StaffPick =
  | { kind: 'any' }
  | { kind: 'practitioner'; practitioner: AppointmentCatalogPractitioner };

/** One service ticked on the picker, at its staff length. */
type ServicePick = { option: AppointmentServiceOption; durationOverride: number | null };

/**
 * Staff-first, a visit of several people (web split-visit plan 6.2, "Add a service with someone
 * else"): a person chosen before the one on screen, with the services ticked for them.
 */
type StaffFirstGroup = { pick: StaffPick; picks: ServicePick[] };

const EMPTY_GUEST: GuestDetails = {
  first_name: '',
  last_name: '',
  phone: '',
  email: '',
  special_requests: undefined,
};

type ServiceBookingFlowProps = {
  /** Called with the new booking id after a successful create. */
  onCreated: (bookingId: string) => void;
};

/**
 * Multi-step appointment/service booking wizard. Extracted verbatim from the
 * old NewBookingScreen so the (well-tested) service flow is unchanged; the
 * screen shell now renders this under the "Services" tab.
 */
export function ServiceBookingFlow({ onCreated }: ServiceBookingFlowProps) {
  const router = useRouter();
  const {
    venueId,
    timeZone,
    currency,
    anyAvailableEnabled,
    staffFirstEnabled,
    isLinked,
    isCollective,
    servicesLayout,
    signedInVenueId,
  } = useBookingFormVenue();
  // The phone picker's starting country (web parity: EUR venues → IE, else GB).
  const phoneDefaultCountry = defaultPhoneCountryForVenueCurrency(currency);
  const { ownerVenueId } = useLinkedVenueContext();
  const {
    guestId: guestIdParam,
    date: dateParam,
    practitionerId: practitionerIdParam,
    time: timeParam,
    intent: intentParam,
  } = useLocalSearchParams<{
    guestId?: string;
    date?: string;
    practitionerId?: string;
    time?: string;
    intent?: string;
  }>();
  // Walk-in entry point (?intent=walk-in) — start the source toggle on Walk-in.
  const isWalkInIntent = intentParam === 'walk-in';
  const prefilledGuestId =
    typeof guestIdParam === 'string' && guestIdParam.length > 0 ? guestIdParam : null;
  // Prefill from a calendar empty-slot tap (date / practitioner / time).
  const prefilledDate =
    typeof dateParam === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : null;
  // Other people's diaries (roles plan §5.11): the open scope, allowing everything, unless this
  // person is View only or Hidden.
  const diary = useDiaryScope();
  // A calendar this person may not book on is never preselected (the calendar does not send one;
  // a deep link or an older screen might).
  const prefilledPractitionerId =
    typeof practitionerIdParam === 'string' &&
    practitionerIdParam.length > 0 &&
    diary.allows(practitionerIdParam)
      ? practitionerIdParam
      : null;
  const prefilledTime =
    typeof timeParam === 'string' && /^\d{2}:\d{2}$/.test(timeParam) ? timeParam : null;
  // "+", then Walk-in sends the time it is now, which nobody tapped: nothing to explain about it.
  const timeWasTapped = !isWalkInIntent || prefilledPractitionerId !== null;

  // Catalog comes from the public, venue_id-keyed endpoint — for a linked venue
  // we pass its id, not our own. `include_hidden` (staff-only add-on groups) is
  // honoured only for an authenticated session on the SAME venue, so it's off
  // when booking into a linked venue. A collective is the exception (web
  // 2026-09-05): a member's session gets the hidden groups there too. (Web #178
  // withdrew the members' own services from that catalogue again: every
  // service a collective resolves is one of its combined offerings.)
  /**
   * Staff "Override availability" (web #187): book any service with anyone, on
   * any date from today and at any time, over anything, with the engine's
   * reasons shown rather than enforced. Off by default, per booking, never
   * sticky. With it on the catalogue lists every person with every service.
   */
  const [availabilityOverride, setAvailabilityOverride] = useState(false);
  /** The dry run's reasons for the chosen time, shown on the review step. */
  const [overrideWarnings, setOverrideWarnings] = useState<string[] | null>(null);
  const [overrideChecking, setOverrideChecking] = useState(false);
  /** Raised by Back: an answer for a time staff have left is not acted on. */
  const checkToken = useRef(0);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const catalogQuery = useAppointmentCatalog(venueId, {
    includeHidden: !isLinked || isCollective,
    overrideAvailability: availabilityOverride,
  });
  /**
   * View only and Hidden (roles plan §5.11, §7.3): a new appointment goes only on this person's own
   * calendars, so the catalogue offers only those (the server refuses the rest, and "Any available"
   * already pools only them). Everyone else gets the catalogue exactly as loaded.
   */
  const bookableCatalog = useMemo(
    () => catalogForDiary(catalogQuery.data, diary),
    [catalogQuery.data, diary],
  );
  const validateSlot = useValidateAppointmentSlot();
  // Staff service list — the reliable source of each service's booking window
  // (min notice / same-day). The booking catalog omits min_booking_notice_hours
  // for legacy venues, so we read it from here for every venue type.
  const managedServicesQuery = useManagedServices();
  const prefillGuestQuery = useGuestDetail(prefilledGuestId);

  // Keyed step machine — navigate by step KEY, never by raw index. The active
  // step is the source of truth; the steps array is derived for the indicator
  // and for computing next/previous, so a mid-flow change to which steps exist
  // can never strand the user on a step missing its prerequisites.
  const [currentStepKey, setCurrentStepKey] = useState<StepKey>('service');
  /**
   * The day and time already known (UX audit AD-2): a tapped slot, or the time of a booking whose
   * services are being changed. `pinned` asks only whether it is still free; `time` shows that day's
   * times (it was not free, or staff pressed Change); `full` asks for the day, then the time.
   */
  const [pin, setPin] = useState<{ date: string; time: string } | null>(() =>
    prefilledDate && prefilledTime ? { date: prefilledDate, time: prefilledTime } : null,
  );
  const [when, setWhen] = useState<'pinned' | 'time' | 'full'>(() =>
    prefilledDate &&
    prefilledTime &&
    prefilledPractitionerId &&
    prefilledDate >= calendarDateInTimeZone(new Date(), timeZone)
      ? 'pinned'
      : 'full',
  );
  /** The first page's Change: the tapped time is put aside, and the services are everyone's. */
  const [pinDropped, setPinDropped] = useState(false);
  /** Someone other than the tapped column's person is wanted, so the lists stop being theirs. */
  const [scopeDropped, setScopeDropped] = useState(false);
  const scopedPractitionerId = scopeDropped ? null : prefilledPractitionerId;
  /** From a known time a tap on a service goes on; this is "Choose more than one service". */
  const [pickMany, setPickMany] = useState(false);
  /** A typed time in place of the day's list, for one that is not in it (AD-7). */
  const [anyTime, setAnyTime] = useState(false);
  /**
   * Which question this session asks first. Pinned ONCE (see the render-time
   * adjustment below), so the steps are never rearranged under someone
   * part-way through. `null` until the venue is known — its `staff_first_booking_flow`
   * setting is what decides, and nothing renders before `venueId` exists.
   */
  const [ordering, setOrdering] = useState<AppointmentFlowOrdering | null>(null);
  const isStaffFirst = ordering === 'staff_first';
  /**
   * Staff-first only: the person chosen at the first step. `{ kind: 'any' }` is
   * the pooled option, distinct from "not chosen yet" (null) — a pooled pick
   * legitimately has no practitioner.
   */
  const [staffPick, setStaffPick] = useState<StaffPick | null>(null);
  const [selectedService, setSelectedService] = useState<AppointmentServiceOption | null>(null);
  // Whether THIS flow includes the practitioner-choice step. Captured at service
  // selection (true when 2+ staff offer it and it wasn't pre-scoped) and cleared
  // once a practitioner is chosen — deriving it from the live `selectedService`
  // is ambiguous (a real-practitioner pick looks identical to the initial row).
  const [needsPractitionerStep, setNeedsPractitionerStep] = useState(false);
  // Default to today (or the prefilled date) so the date page opens with a
  // selection and the Continue button is immediately enabled.
  const [selectedDate, setSelectedDate] = useState<string | null>(
    () => prefilledDate ?? calendarDateInTimeZone(new Date(), timeZone),
  );
  const [selectedSlot, setSelectedSlot] = useState<AppointmentSlot | null>(null);
  /** The start booked over what is in the way, from the time step rather than the tick box. */
  const [overriddenStart, setOverriddenStart] = useState<string | null>(null);
  const overriding =
    availabilityOverride || (overriddenStart !== null && selectedSlot?.start_time === overriddenStart);
  /** Who a walk-in went to, once "Any available" was settled (AD-3). */
  const [walkInLine, setWalkInLine] = useState<string | null>(null);
  const [walkInFrom, setWalkInFrom] = useState<StepKey>('date');
  /** The slot for the booking, with what it overrides when it was booked over something. */
  const pickSlot = useCallback((slot: AppointmentSlot, overrides: string[] | null = null) => {
    setSelectedSlot(slot);
    setOverriddenStart(overrides ? slot.start_time : null);
    setOverrideWarnings(overrides);
    setWalkInLine(null);
  }, []);
  const [selectedVariant, setSelectedVariant] = useState<AppointmentCatalogVariant | null>(null);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [durationOverride, setDurationOverride] = useState<number | null>(null);
  const [source, setSource] = useState<'phone' | 'walk-in'>(isWalkInIntent ? 'walk-in' : 'phone');
  // Staff "Require deposit" toggle (confirm step) + existing-contact flag — both
  // feed the create payload to match the web (`require_deposit`/`returning_guest`).
  const [requireDeposit, setRequireDeposit] = useState(false);
  const [returningGuest, setReturningGuest] = useState(false);
  const today = calendarDateInTimeZone(new Date(), timeZone);
  const [monthAnchor, setMonthAnchor] = useState<string>(prefilledDate ?? today);
  const [guest, setGuest] = useState<GuestDetails>(EMPTY_GUEST);
  const guestFormRef = useRef<GuestFormHandle>(null);
  const [guestPrefilled, setGuestPrefilled] = useState(false);
  const [rebookApplied, setRebookApplied] = useState(false);
  const [rebookContactReadOnly, setRebookContactReadOnly] = useState(false);
  // Multi-service (back-to-back) visit: the chained segments for ONE client.
  // null until a slot is picked (when the venue supports the multi-service step).
  const [multiServiceSegments, setMultiServiceSegments] = useState<MultiServiceSegment[] | null>(
    null,
  );
  const [multiServiceError, setMultiServiceError] = useState<string | null>(null);
  /** The typed start, minutes since midnight; opens at the tapped time or the venue's clock, on a 5-minute step. */
  const [overrideMinutes, setOverrideMinutes] = useState<number>(() => {
    const [h, m] = (prefilledTime ?? venueLocalTime(timeZone)).split(':').map(Number);
    return Math.round(((h ?? 9) * 60 + (m ?? 0)) / 5) * 5;
  });
  // Group mode (multiple distinct attendees) hands off to GroupBookingFlow.
  const [groupMode, setGroupMode] = useState(false);
  /** The page that finds, or asks, who is free for a walk-in is up. */
  const [walkInOpen, setWalkInOpen] = useState(false);
  // Multi-service picker (web 2026-09-02): the ticks, in visit order, and the
  // services after the first with their options. Owned here rather than by the
  // picker so "Change services" returns with the choices still ticked.
  const [pendingServiceIds, setPendingServiceIds] = useState<string[]>([]);
  const [pendingOverrides, setPendingOverrides] = useState<Record<string, number>>({});
  const [chainExtras, setChainExtras] = useState<ChainExtra[]>([]);
  const [chainCursor, setChainCursor] = useState<ChainCursor | null>(null);
  /**
   * A person per service (web split-visit plan 6.1): one entry per service of the visit, the first
   * then each extra, holding a calendar id, the "any available" id, or null until chosen. Null while
   * one person takes the whole visit, which is today's flow, unchanged.
   */
  const [visitPeople, setVisitPeople] = useState<StoredPersonChoice[] | null>(null);
  /** Staff-first: the people chosen before the one on screen, each with their services, in order (6.2). */
  const [staffFirstGroups, setStaffFirstGroups] = useState<StaffFirstGroup[]>([]);
  /**
   * The follow-on step (web follow-on plan 4.1), opened from the line that offers it: the visit's
   * services when it opened (a staff-first visit's earlier people's first), this person's ticks, and
   * the page it was opened from. Kept after the step so Back returns to it with the picks ticked.
   */
  const [followOnBase, setFollowOnBase] = useState<{
    from: 'service' | 'confirm';
    ids: string[];
    picks: ServicePick[];
  } | null>(null);
  /** The picks on the follow-on step, by group. */
  const [followOnPicks, setFollowOnPicks] = useState<Record<string, string[]>>({});
  /** Staff-first: follow-on picks the chosen person does not do, ticked for the next person (4.3). */
  const [carriedServiceIds, setCarriedServiceIds] = useState<string[]>([]);
  const accessToken = useAccessToken();

  // Practitioners able to perform the selected service — and, for a multi-service
  // visit, EVERY service in it: the whole visit is with one person.
  const servicePractitioners: AppointmentCatalogPractitioner[] = useMemo(() => {
    if (!selectedService || !bookableCatalog) return [];
    const wanted = [selectedService.serviceId, ...chainExtras.map((e) => e.option.serviceId)];
    return bookableCatalog.practitioners.filter((p) =>
      wanted.every((id) => p.services.some((s) => s.id === id)),
    );
  }, [selectedService, chainExtras, bookableCatalog]);

  /** The visit's services in order: the first, then each extra. */
  const visitServiceIds = useMemo(
    () => (selectedService ? [selectedService.serviceId, ...chainExtras.map((e) => e.option.serviceId)] : []),
    [selectedService, chainExtras],
  );
  /** Several services with a person each: the server plans the times across people (8.3). */
  /** The same named person for every service: booked exactly as a visit with one person always was. */
  const onePersonThroughout =
    visitPeople != null &&
    visitPeople.length > 1 &&
    visitPeople.every((c) => !!c && c !== ANY_AVAILABLE_PRACTITIONER_ID && c === visitPeople[0]);
  /** A person per service is in play for the times and the booking: the visit really is split, or "any". */
  const perServiceActive = visitServiceIds.length > 1 && visitPeople != null && !onePersonThroughout;
  /** What the flow asked for each service of the visit, in order: its option, choices and length. */
  const visitAsks: VisitPlanAsk[] = useMemo(
    () =>
      selectedService
        ? [
            { option: selectedService, variant: selectedVariant, addonIds: selectedAddonIds, durationOverride },
            ...chainExtras.map((e) => ({
              option: e.option,
              variant: e.variant,
              addonIds: e.addonIds,
              durationOverride: e.durationOverride,
            })),
          ]
        : [],
    [selectedService, selectedVariant, selectedAddonIds, durationOverride, chainExtras],
  );
  /** A member business's name on a collective, for the review's headings and the money per business. */
  const businessNameOf = useCallback(
    (venueId: string) => {
      const p = catalogQuery.data?.practitioners.find((x) => x.owning_venue_id === venueId);
      // The staff label tells two venues of one name apart (web 2026-11-05).
      return p?.owning_venue_label?.trim() || p?.owning_venue_name || 'Another business';
    },
    [catalogQuery.data],
  );

  /**
   * A collective booking on a calendar guests cannot book (web `staffCalendarNotice`, 2026-10-28):
   * the notes staff are told for the chosen calendar and service(s), and whether its venue can take
   * card payments at all. The confirm step shows the notes and, without cards, offers no deposit
   * or card hold.
   */
  const calendarNotice = useMemo(() => {
    if (!selectedService || !selectedSlot) return NO_STAFF_CALENDAR_NOTICE;
    const segments = multiServiceSegments && multiServiceSegments.length > 1 ? multiServiceSegments : null;
    // Each service's own calendar (8.9): a visit with a person per service has a calendar each.
    if (segments) return staffVisitNotice(catalogQuery.data, segments);
    const calendarId =
      selectedService.practitionerId === ANY_AVAILABLE_PRACTITIONER_ID
        ? selectedSlot.practitioner_id
        : selectedService.practitionerId;
    return staffCalendarNotice(catalogQuery.data, calendarId, [selectedService.serviceId]);
  }, [selectedService, selectedSlot, multiServiceSegments, catalogQuery.data]);

  // Booking-window settings for the selected service (min notice / same-day).
  // The staff availability endpoint returns past + inside-notice slots, so the
  // time step filters with these. Prefer the managed-services value (present for
  // every venue type), fall back to the catalog, then the web default (1h /
  // same-day allowed). `?? ` preserves an explicit 0 (zero notice).
  const selectedCatalogService = useMemo(() => {
    if (!selectedService || !bookableCatalog) return null;
    for (const p of bookableCatalog.practitioners) {
      const svc = p.services.find((s) => s.id === selectedService.serviceId);
      if (svc) return svc;
    }
    return null;
  }, [selectedService, bookableCatalog]);

  const bookingWindow = useMemo(() => {
    // Somebody standing at the desk is not held to notice (nor is the save).
    if (source === 'walk-in') return { minNoticeHours: 0, allowSameDay: true };
    const managed = managedServicesQuery.data?.services.find(
      (s) => s.id === selectedService?.serviceId,
    );
    return {
      minNoticeHours:
        managed?.min_booking_notice_hours ??
        selectedCatalogService?.min_booking_notice_hours ??
        1,
      allowSameDay:
        managed?.allow_same_day_booking ??
        selectedCatalogService?.allow_same_day_booking ??
        true,
    };
  }, [managedServicesQuery.data, selectedService?.serviceId, selectedCatalogService, source]);

  /**
   * Which practitioner the SERVICE LIST is scoped to. Staff-first scopes it to
   * the person just chosen (a pooled pick stays unscoped, so the list is the
   * union everyone offers); otherwise it is the calendar-tapped column, as before.
   */
  const serviceScopePractitionerId = isStaffFirst
    ? staffPick?.kind === 'practitioner'
      ? staffPick.practitioner.id
      : null
    : scopedPractitionerId;

  const addonGroups = useMemo(() => selectedService?.addonGroups ?? [], [selectedService]);
  const hasAddons = addonGroups.length > 0;
  const serviceVariants = selectedService?.variants ?? [];
  const hasVariants = serviceVariants.length > 0;

  // The ordered steps for THIS flow. Derived from the current selection — used
  // only to render the indicator and to compute the next/previous KEY.
  const steps: StepKey[] = useMemo(() => {
    // Staff-first asked who FIRST, so the person is already settled and the
    // practitioner step (which sits after the service) has nothing left to ask.
    const includePractitioner = !isStaffFirst && !!selectedService && needsPractitionerStep && !visitPeople;
    // A person per service (6.1) takes the person step's place.
    const includeVisitPeople = !isStaffFirst && !!selectedService && !!visitPeople;
    // The multi-service review sits between the time and the confirm step. Only a visit of
    // several services has one (segments seeded once its time is chosen).
    const includeMultiService = (multiServiceSegments?.length ?? 0) > 0;
    // The extras' options (variants, add-ons) are asked in turn, first extra
    // first, before the times — one step that walks them.
    const includeChainOptions = nextChainCursor(chainExtras, 0) !== null;
    return [
      ...(isStaffFirst ? (['staff_pick'] as StepKey[]) : []),
      'service',
      ...(followOnBase ? (['follow_on'] as StepKey[]) : []),
      ...(includePractitioner ? (['practitioner'] as StepKey[]) : []),
      ...(includeVisitPeople ? (['visit_people'] as StepKey[]) : []),
      ...(hasVariants ? (['variant'] as StepKey[]) : []),
      ...(hasAddons ? (['addons'] as StepKey[]) : []),
      ...(includeChainOptions ? (['chain_options'] as StepKey[]) : []),
      ...(when === 'pinned' ? (['slot_check'] as StepKey[]) : when === 'time' ? (['time'] as StepKey[]) : (['date', 'time'] as StepKey[])),
      ...(walkInOpen ? (['start_now'] as StepKey[]) : []),
      ...(includeMultiService ? (['multi_service'] as StepKey[]) : []),
      'confirm',
    ];
  }, [
    isStaffFirst,
    selectedService,
    needsPractitionerStep,
    visitPeople,
    hasVariants,
    hasAddons,
    chainExtras,
    multiServiceSegments,
    followOnBase,
    when,
    walkInOpen,
  ]);

  // Pin the ordering the first time the venue is known — its feature flag is the
  // deciding input, and `if (!venueId) return null` below means no step has been
  // shown yet, so this can never rearrange a flow in progress. Render-time
  // adjustment (the pattern used for seeding elsewhere), guarded to run once.
  if (ordering === null && venueId) {
    const resolved = resolveAppointmentFlowOrdering({
      flagEnabled: staffFirstEnabled,
      prefilledDate,
      prefilledTime,
      prefilledPractitionerId,
      isWalkIn: isWalkInIntent,
      // A pending rebook is read asynchronously and cannot be known here; the
      // rebook effect flips this back to service-first when it resolves one.
      rebookSeededAppointment: false,
    });
    setOrdering(resolved);
    if (resolved === 'staff_first') {
      setCurrentStepKey('staff_pick');
      // The person is asked first there, so nothing is settled by the tap but the day.
      setWhen('full');
    }
  }

  const goToStep = useCallback((key: StepKey) => setCurrentStepKey(key), []);
  /** The first of the steps that settle the time. */
  const firstWhenStep: StepKey = when === 'pinned' ? 'slot_check' : when === 'time' ? 'time' : 'date';
  /** The day's times: from a known time, the only step left of the two. */
  const goToTime = useCallback(() => {
    setWhen((prev) => (prev === 'full' ? 'full' : 'time'));
    setCurrentStepKey('time');
  }, []);

  const { fillOthers, keepPeople, forgetPeople, startingChoices } = useVisitPeopleChoices({
    people: bookableCatalog?.practitioners,
    isCollective,
    anyAllowed: anyAvailableEnabled && !availabilityOverride,
  });

  /**
   * The first service of the visit was chosen, with the extras that follow it.
   * Decides the practitioner step (only people who offer EVERY service count),
   * widens a pooled staff-first pick, seeds the extras' options walk, and moves
   * on: practitioner → the first service's option / add-ons → the extras'
   * options → date.
   */
  const chooseService = useCallback(
    (
      option: AppointmentServiceOption,
      customDuration: number | null,
      extras: ChainExtra[],
      /** "Someone else": the services are everyone's again, whoever was tapped. */
      anyone = false,
      /** The visit already has its time: ask about that one again, not for a day. */
      held = false,
    ) => {
      const scopedTo = anyone ? null : scopedPractitionerId;
      // A known time is asked about again for the services as they now are.
      const known = held || (pin !== null && when !== 'full');
      if (known) setWhen('pinned');
      setAnyTime(false);
      setOverrideError(null);
      const wanted = [option.serviceId, ...extras.map((e) => e.option.serviceId)];
      const practitioners = bookableCatalog
        ? bookableCatalog.practitioners.filter((p) =>
            wanted.every((id) => p.services.some((s) => s.id === id)),
          )
        : [];
      // Staff-first already has the person. A named practitioner arrives
      // scoped by `dedupeCatalogServices`; a pooled pick has to be widened
      // to the sentinel here, exactly as the practitioner step does it.
      const resolved: AppointmentServiceOption =
        isStaffFirst && staffPick?.kind === 'any'
          ? {
              ...option,
              practitionerId: ANY_AVAILABLE_PRACTITIONER_ID,
              practitionerName: 'Any available',
              // Several services are "any" each (below), so the first one's pool is everyone who does it.
              candidatePractitionerIds: (wanted.length > 1
                ? (bookableCatalog?.practitioners ?? []).filter((p) => p.services.some((s) => s.id === option.serviceId))
                : practitioners
              ).map((p) => p.id),
            }
          : option;
      setSelectedService(resolved);
      setSelectedSlot(null);
      setSelectedVariant(null);
      setSelectedAddonIds([]);
      setMultiServiceSegments(null);
      setMultiServiceError(null);
      // Custom duration is chosen here (web parity); variant services
      // defer it to the variant step and pass null.
      setDurationOverride(customDuration ?? null);
      setRequireDeposit(false);
      setChainExtras(extras);
      const cursor = nextChainCursor(extras, 0);
      setChainCursor(cursor);
      // Who does each service (web split-visit plan 6.1). Whenever more than one person could take
      // part of the visit, straight to a person for each (web 2026-11-05: staff missed "Choose
      // someone different for each service"); a choice fills the other services that person does.
      // Staff-first and a tapped column keep their person, except that staff-first "Any available"
      // for several services is "any" for each one, so the times may use different people where
      // nobody does it all (the server keeps one person when it can).
      const mode =
        isStaffFirst || scopedTo
          ? 'single_service'
          : visitPersonMode(bookableCatalog?.practitioners ?? [], wanted);
      const perService = mode === 'per_service' || mode === 'unavailable' || mode === 'choose';
      const anyForEach = isStaffFirst && staffPick?.kind === 'any' && wanted.length > 1;
      setVisitPeople(
        perService ? startingChoices(wanted, known && !anyone) : anyForEach ? wanted.map(() => ANY_AVAILABLE_PRACTITIONER_ID) : null,
      );
      // Decide whether this flow runs the practitioner-choice step:
      // only when 2+ staff offer every service and it wasn't pre-scoped.
      // Staff-first never does — the person came first.
      const needsPractitioner =
        !isStaffFirst &&
        !scopedTo &&
        !perService &&
        practitioners.length >= 2;
      setNeedsPractitionerStep(needsPractitioner);
      if (perService) {
        goToStep('visit_people');
      } else if (needsPractitioner) {
        goToStep('practitioner');
      } else if ((resolved.variants ?? []).length > 0) {
        goToStep('variant');
      } else if ((resolved.addonGroups ?? []).length > 0) {
        goToStep('addons');
      } else if (cursor) {
        goToStep('chain_options');
      } else {
        goToStep(known ? 'slot_check' : 'date');
      }
    },
    [bookableCatalog, isStaffFirst, staffPick, scopedPractitionerId, goToStep, pin, when, startingChoices],
  );

  /** Advance to the next step KEY after `from` in the active steps array. */
  const advanceFrom = useCallback(
    (from: StepKey) => {
      const index = steps.indexOf(from);
      const next = index >= 0 ? steps[index + 1] : undefined;
      if (next) setCurrentStepKey(next);
    },
    [steps],
  );

  /**
   * The visit's segments from a start: the server's own plan when a person per service was asked for
   * (8.3), else laid out here (one person's visit, Start Now, a time booked over something). `people`
   * names who takes it when "Any available" has been settled: one for the visit, or one per service,
   * each with their own length and price.
   */
  const buildChainFromSlot = useCallback(
    (slot: AppointmentSlot, people?: readonly string[]): MultiServiceSegment[] | null => {
      if (!selectedService) return null;
      if (!people && perServiceActive && slot.segments) return segmentsFromVisitPlan(slot.segments, visitAsks);
      const catalogPeople = bookableCatalog?.practitioners ?? [];
      const idAt = (index: number): string | null => {
        if (people) return people[index] ?? people[0] ?? null;
        if (!perServiceActive) return null;
        const choice = visitPeople?.[index] ?? null;
        return choice && choice !== ANY_AVAILABLE_PRACTITIONER_ID
          ? choice
          : visitAsks[index]?.option.candidatePractitionerIds?.[0] ?? null;
      };
      // Part of a visit while its people are still being found: only the services that have one.
      const asks = people && perServiceActive ? visitAsks.slice(0, people.length) : visitAsks;
      return buildVisitChain({
        asks: people
          ? asks.map((ask, i) => {
              const own = anyAvailableAsAssigned(ask.option, ask.variant, idAt(i), catalogPeople);
              return { ...ask, option: own.service, variant: own.variant };
            })
          : asks,
        startTime: slot.start_time,
        acrossPeople: perServiceActive,
        personFor: (index) => {
          const id = idAt(index);
          const person = id ? catalogPeople.find((p) => p.id === id) : undefined;
          return person
            ? { id: person.id, name: person.name, venueId: perServiceActive ? person.owning_venue_id : null }
            : { id: slot.practitioner_id, name: slot.practitioner_name ?? selectedService.practitionerName ?? '' };
        },
      });
    },
    [selectedService, perServiceActive, visitPeople, visitAsks, bookableCatalog],
  );

  /** On with a time: to the review for a visit of several services, else straight to the confirm step. */
  const goOnWithSlot = useCallback(
    (slot: AppointmentSlot, overrides: string[] | null = null, laidOut?: MultiServiceSegment[]) => {
      const chain = laidOut ?? buildChainFromSlot(slot);
      if (!chain) {
        // The server's plan is for services since changed: the times are asked for again.
        setSelectedSlot(null);
        setMultiServiceError(chainNoLongerFitsMessage(slot.start_time));
        goToTime();
        return;
      }
      pickSlot(slot, overrides);
      setMultiServiceSegments(chain.length > 1 ? chain : null);
      setMultiServiceError(null);
      setOverrideError(null);
      goToStep(chain.length > 1 ? 'multi_service' : 'confirm');
    },
    [buildChainFromSlot, pickSlot, goToStep, goToTime],
  );

  /**
   * The `services` chain the day view carries once the visit has more than one
   * service: each segment with its variant, add-ons and staff duration, so the
   * server offers only the starts where the whole visit fits with one person.
   */
  const serviceChainParam: ServiceChainSegmentParam[] | null = useMemo(() => {
    if (!selectedService || chainExtras.length === 0) return null;
    // A person per service: each service names its own person (or "any"), so the server plans the
    // visit across people and says who and when for every service (8.3).
    const people = perServiceActive ? visitPeople : null;
    return visitAsks.map((ask, i) => ({
      service_id: ask.option.serviceId,
      ...(people?.[i] ? { practitioner_id: people[i] } : {}),
      variant_id: ask.variant?.id ?? null,
      addon_ids: [...ask.addonIds],
      duration_minutes: ask.durationOverride,
    }));
  }, [selectedService, chainExtras.length, visitAsks, perServiceActive, visitPeople]);

  // The month route only knows one length: the visit as one block (web parity;
  // a green day can still show no times when breaks split it — the day view is exact).
  //
  // A person per service: the month asks of the first person's run (8.3); useVisitMonthFilter checks each day.
  const monthLead =
    perServiceActive && visitPeople
      ? leadingSamePersonCount(choicesAsPersonChoices(visitPeople, ANY_AVAILABLE_PRACTITIONER_ID))
      : null;
  const chainSpanForMonth: number | null =
    serviceChainParam && (monthLead == null || monthLead > 1)
      ? chainSpanMinutes(visitAsks.slice(0, monthLead ?? undefined).map(visitAskLength))
      : null;

  /** A slot the day's list does not hold (now, or a typed time), for `personId` or the chosen person. */
  const slotAt = useCallback(
    (time: string, personId?: string | null): AppointmentSlot | null => {
      if (!selectedService) return null;
      const id =
        personId ??
        (selectedService.practitionerId === ANY_AVAILABLE_PRACTITIONER_ID
          ? selectedService.candidatePractitionerIds?.[0] ?? selectedService.practitionerId
          : selectedService.practitionerId);
      const people = bookableCatalog?.practitioners ?? [];
      const own = anyAvailableAsAssigned(selectedService, selectedVariant, id, people);
      return {
        practitioner_id: id,
        practitioner_name: people.find((p) => p.id === id)?.name ?? selectedService.practitionerName ?? '',
        service_id: selectedService.serviceId,
        service_name: selectedService.serviceName,
        start_time: `${time.slice(0, 5)}:00`,
        duration_minutes: durationOverride ?? own.variant?.duration_minutes ?? own.service.durationMinutes,
        price_pence: (own.variant?.price_pence ?? own.service.pricePence) ?? null,
      };
    },
    [selectedService, selectedVariant, durationOverride, bookableCatalog],
  );

  /**
   * The override's dry run: what is in the way of each service of `chain`, from the `from`th on. A
   * refusal the override cannot lift (an unknown person, a length outside the limits) stays one.
   */
  const dryRun = async (
    chain: MultiServiceSegment[],
    date: string,
    { from = 0, named = false }: { from?: number; named?: boolean } = {},
  ): Promise<SlotCheckAnswer> => {
    const bodies = overrideDryRunBodies({
      venueId: venueId ?? '',
      bookingDate: date,
      chain,
      customDurationOf: segmentCustomDurationMinutes,
    });
    const warnings: string[] = [];
    for (let i = from; i < bodies.length; i += 1) {
      const res = await validateSlot.mutateAsync(bodies[i]!);
      if (!res.ok) return { ok: false, error: res.error ?? 'This time cannot be booked.' };
      warnings.push(...(named ? prefixOverrideWarnings(chain[i]!, res.warnings) : res.warnings ?? []));
    }
    return { ok: true, warnings };
  };

  /** Puts a walk-in at `time` together and goes to the confirm step, past the list and the review. */
  const walkInFound = ({ todayIso, time, people, choices, warnings }: WalkInFound, settled = true) => {
    const slot = slotAt(time, people[0]);
    const chain = slot && buildChainFromSlot(slot, settled ? people : undefined);
    if (!slot || !chain) return;
    setMonthAnchor(todayIso);
    setSelectedDate(todayIso);
    pickSlot(slot, warnings);
    setMultiServiceSegments(chain.length > 1 ? chain : null);
    setMultiServiceError(null);
    if (settled && !warnings) setWalkInLine(walkInLineFor(chain.map((s) => s.practitionerName), choices.includes(null)));
    goToStep('confirm');
  };
  const walkIn = useWalkInNow({
    serviceNameAt: (index) => (perServiceActive ? visitAsks[index] : visitAsks[0])?.option.serviceName ?? '',
    candidatesFor: (index, before) => {
      const people = bookableCatalog?.practitioners ?? [];
      const ids = perServiceActive
        ? people.filter((p) => offersService(p, visitServiceIds[index]!)).map((p) => p.id)
        : selectedService?.candidatePractitionerIds ?? [];
      // A visit's people must be able to share it: on a collective, by address (visit people rule).
      const venues = before.map((id) => people.find((p) => p.id === id)?.owning_venue_id).filter((v): v is string => !!v);
      return people
        .filter((p) => ids.includes(p.id) && (!isCollective || personFitsBusinesses(p, [...new Set(venues)])))
        .map((p) => ({ id: p.id, name: p.name }));
    },
    check: async (people, run) => {
      const slot = slotAt(run.time, people[0]);
      const chain = slot && buildChainFromSlot(slot, people);
      if (!chain) return { ok: false, error: 'This time cannot be booked.' };
      // One person takes the whole visit, or each is asked about their own part of it.
      return dryRun(chain, run.todayIso, { from: perServiceActive ? people.length - 1 : 0 });
    },
    onFound: walkInFound,
  });
  if (walkInOpen !== (walkIn.step !== null)) setWalkInOpen(walkIn.step !== null);

  // Walk-in "Start Now" (web parity: the staff walk-in button on the date/time
  // step). Books the chosen service at the current venue-local time WITHOUT picking
  // a slot. The create posts source:'walk-in', so the server stamps it "Started" and
  // it lands on the calendar immediately. With "Any available" the server is asked
  // who is free this minute, rather than taking the first person listed (AD-3).
  const startWalkInNow = (todayIso: string) => {
    if (!selectedService) return;
    const time = venueLocalTime(timeZone); // HH:mm in the venue timezone
    const choices = (perServiceActive && visitPeople ? visitPeople : [selectedService.practitionerId]).map((id) =>
      id === ANY_AVAILABLE_PRACTITIONER_ID ? null : id,
    );
    if (choices.every((id): id is string => id !== null)) {
      walkInFound({ todayIso, time, people: choices, choices, anyway: false, warnings: null }, false);
      return;
    }
    setWalkInFrom(currentStepKey);
    goToStep('start_now');
    walkIn.start(todayIso, time, choices);
  };

  /** Services already with an earlier person of a staff-first visit (6.2). */
  const earlierVisitServiceIds = useMemo(
    () => staffFirstGroups.flatMap((g) => g.picks.map((p) => p.option.serviceId)),
    [staffFirstGroups],
  );

  // ── Multi-service (back-to-back) visit ────────────────────────────────────
  // The concrete practitioner the whole visit is with — resolved from the chosen
  // slot ("Any available" rows pick the slot's real practitioner). Used to offer
  // "Add another service" with that same practitioner only (server requires it).
  const visitPractitioner: AppointmentCatalogPractitioner | null = useMemo(() => {
    if (!bookableCatalog || !selectedSlot) return null;
    return bookableCatalog.practitioners.find((p) => p.id === selectedSlot.practitioner_id) ?? null;
  }, [bookableCatalog, selectedSlot]);


  /**
   * "Change services" and "Add another service": back to the picker with the visit's services still
   * ticked. The time already chosen is kept, and asked about again for the services as they end up.
   */
  const changeServices = useCallback(() => {
    if (selectedDate && selectedSlot) {
      keepPeople(visitServiceIds, visitPeople, selectedService?.practitionerId);
      setPin({ date: selectedDate, time: selectedSlot.start_time.slice(0, 5) });
      setWhen('pinned');
      setPinDropped(false);
    }
    setPickMany(true);
    setPendingServiceIds(visitAsks.map((ask) => ask.option.serviceId).filter((id) => !earlierVisitServiceIds.includes(id)));
    setMultiServiceSegments(null);
    setMultiServiceError(null);
    setSelectedSlot(null);
    goToStep('service');
  }, [goToStep, selectedDate, selectedSlot, visitAsks, earlierVisitServiceIds, keepPeople, visitServiceIds, visitPeople, selectedService]);

  /**
   * Take the service at `index` of the visit out of what is chosen, so the
   * selection (`selectedService` then `chainExtras`, in visit order) stays the
   * visit the review shows: the times step, "Change services" and a one-service
   * booking all read it. The first service out makes the next one first, with
   * the same person.
   */
  const dropServiceFromSelection = useCallback(
    (index: number) => {
      const removedId =
        index === 0 ? selectedService?.serviceId : chainExtras[index - 1]?.option.serviceId;
      if (index === 0) {
        const [head, ...rest] = chainExtras;
        if (!head || !selectedService) return;
        // A person per service: the next service is already its own person's option.
        setSelectedService(
          visitPeople
            ? head.option
            : {
                ...head.option,
                practitionerId: selectedService.practitionerId,
                practitionerName: selectedService.practitionerName,
                candidatePractitionerIds: selectedService.candidatePractitionerIds,
              },
        );
        setSelectedVariant(head.variant);
        setSelectedAddonIds(head.addonIds);
        setDurationOverride(head.durationOverride);
        setChainExtras(rest);
      } else {
        setChainExtras((prev) => prev.filter((_, i) => i !== index - 1));
      }
      setPendingServiceIds((prev) =>
        prev[index] === removedId ? prev.filter((_, i) => i !== index) : prev,
      );
      setVisitPeople((prev) => (prev ? prev.filter((_, i) => i !== index) : prev));
    },
    [selectedService, chainExtras, visitPeople],
  );

  /**
   * A person per service: the review's services changed (one removed), so the server is asked again
   * for the visit at the same start rather than the app re-laying the times (web
   * `replanVisitAtStart`, 6.1, G22). Each service keeps the person the review showed. Null when the
   * start no longer fits; 'unreachable' when the question could not be asked.
   */
  const replanVisitAtStart = useCallback(
    async (
      segments: MultiServiceSegment[],
      asks: VisitPlanAsk[],
    ): Promise<MultiServiceSegment[] | null | 'unreachable'> => {
      if (!venueId || !selectedDate || !accessToken) return 'unreachable';
      const start = segments[0]!.startTime.slice(0, 5);
      const chain: ServiceChainSegmentParam[] = segments.map((seg) => ({
        service_id: seg.serviceId,
        practitioner_id: seg.practitionerId,
        variant_id: seg.serviceVariantId ?? null,
        addon_ids: seg.addonIds ?? [],
        duration_minutes: segmentCustomDurationMinutes(seg),
      }));
      try {
        const data = await apiFetch<AppointmentAvailabilityResponse>(
          chainAvailabilityPath({ venueId, date: selectedDate, practitionerId: segments[0]!.practitionerId, chain }),
          { accessToken },
        );
        const slot = (data.practitioners ?? [])
          .flatMap((p) => p.slots)
          .find((sl) => sl.start_time.slice(0, 5) === start && Array.isArray(sl.segments));
        if (!slot?.segments) return null;
        return segmentsFromVisitPlan(slot.segments, asks);
      } catch {
        return 'unreachable';
      }
    },
    [venueId, selectedDate, accessToken],
  );

  /**
   * Re-check a changed visit with the server at its start (web
   * `validateMultiServiceChain`, split-visit plan G22): the same check the
   * override's Continue makes, each service told about the ones before it.
   * Under the override it answers with what it overrides instead of refusing.
   */
  const recheckChain = useCallback(
    async (
      chain: MultiServiceSegment[],
    ): Promise<{ ok: true; warnings: string[] } | { ok: false; error: string }> => {
      const bodies = chainCheckBodies({
        venueId: venueId ?? '',
        bookingDate: selectedDate ?? '',
        chain,
        override: overriding,
        customDurationOf: segmentCustomDurationMinutes,
      });
      const warnings: string[] = [];
      for (let i = 0; i < bodies.length; i += 1) {
        const res = await validateSlot.mutateAsync(bodies[i]!);
        if (!res.ok) return { ok: false, error: res.error ?? 'This time cannot be booked.' };
        warnings.push(...prefixOverrideWarnings(chain[i]!, res.warnings));
      }
      return { ok: true, warnings };
    },
    [venueId, selectedDate, overriding, validateSlot],
  );

  const removingRef = useRef(false);

  /**
   * Remove a service on the review step (split-visit plan G22). The rest is
   * laid out again from the visit's start and asked of the server; when it no
   * longer fits there, the times are shown again for the services as they now
   * are (web `showTimesAgainFor`), rather than leaving the review on a visit
   * that cannot be booked.
   */
  const removeServiceFromChain = useCallback(
    async (index: number) => {
      const prev = multiServiceSegments;
      if (!prev || prev.length <= 1 || index < 0 || index >= prev.length) return;
      // One change at a time: a second tap while the first is being checked waits.
      if (removingRef.current) return;
      removingRef.current = true;
      const firstStart = prev[0]!.startTime;
      const kept = prev.filter((_, i) => i !== index);
      // A person per service with two or more left: the server plans them again at the start.
      if (perServiceActive && kept.length > 1 && !overriding) {
        setMultiServiceError(null);
        const asks = visitAsks.filter((_, i) => i !== index);
        let planned: Awaited<ReturnType<typeof replanVisitAtStart>>;
        try {
          planned = await replanVisitAtStart(
            kept.map((seg, i) => (i === 0 ? { ...seg, startTime: firstStart } : seg)),
            asks,
          );
        } finally {
          removingRef.current = false;
        }
        if (planned === 'unreachable') {
          setMultiServiceError('Could not check this change. Try again.');
          return;
        }
        dropServiceFromSelection(index);
        if (!planned) {
          setSelectedSlot(null);
          setMultiServiceSegments(null);
          setMultiServiceError(chainNoLongerFitsMessage(firstStart));
          goToTime();
          return;
        }
        setMultiServiceSegments(planned);
        return;
      }
      const next = perServiceActive
        ? layVisitSegments(kept, firstStart)
        : recomputeMultiServiceChain(kept, firstStart);
      setMultiServiceError(null);
      let checked: Awaited<ReturnType<typeof recheckChain>>;
      try {
        checked = await recheckChain(next);
      } catch (e) {
        setMultiServiceError(
          e instanceof ApiError ? e.message : 'Could not check this change. Try again.',
        );
        return;
      } finally {
        removingRef.current = false;
      }
      dropServiceFromSelection(index);
      if (!checked.ok) {
        setSelectedSlot(null);
        setMultiServiceSegments(null);
        setOverrideWarnings(null);
        setMultiServiceError(chainNoLongerFitsMessage(firstStart));
        goToTime();
        return;
      }
      setMultiServiceSegments(next);
      if (overriding) setOverrideWarnings(checked.warnings);
      // A visit left with one service is booked as one, from the slot: it names
      // that service. So does a slot whose first service just went.
      const first = next[0]!;
      if (index === 0 || next.length === 1) {
        setSelectedSlot((slot) =>
          slot
            ? {
                ...slot,
                service_id: first.serviceId,
                service_name: first.serviceName,
                duration_minutes: first.durationMinutes,
                // A person per service: the service left is with its own person.
                practitioner_id: first.practitionerId,
                practitioner_name: first.practitionerName,
              }
            : slot,
        );
      }
    },
    [
      multiServiceSegments,
      recheckChain,
      dropServiceFromSelection,
      overriding,
      goToTime,
      perServiceActive,
      visitAsks,
      replanVisitAtStart,
    ],
  );

  /**
   * A person for one service of the visit (6.1). Later choices that no longer fit (their business
   * does not share an address with the one just chosen) are cleared.
   */
  const chooseVisitPerson = useCallback(
    (index: number, choice: string) => {
      const people = bookableCatalog?.practitioners ?? [];
      const picked = visitServiceIds.map((_, i) => (i === index ? choice : visitPeople?.[i] ?? null));
      const fitting = pruneLaterChoices({
        people,
        serviceIds: visitServiceIds,
        choices: picked,
        changedIndex: index,
        isCollective,
        anyId: ANY_AVAILABLE_PRACTITIONER_ID,
      });
      setVisitPeople(fillOthers(visitServiceIds, fitting, index));
    },
    [visitServiceIds, visitPeople, bookableCatalog, isCollective, fillOthers],
  );

  /**
   * Every service has its person: each service's options now come off its own person (an option
   * belongs to one business's service on a collective), so they are asked in turn, then the times.
   */
  const applyVisitPeople = useCallback(
    (firstBase: AppointmentServiceOption, extrasBase: ChainExtra[], chosen: string[]) => {
    const people = bookableCatalog?.practitioners ?? [];
    const optionFor = (base: AppointmentServiceOption, choice: string): AppointmentServiceOption => {
      if (choice === ANY_AVAILABLE_PRACTITIONER_ID) {
        const offering = people.filter((p) => offersService(p, base.serviceId));
        const seeded = (offering[0] && optionForPractitioner(base, offering[0])) || base;
        return {
          ...seeded,
          practitionerId: ANY_AVAILABLE_PRACTITIONER_ID,
          practitionerName: 'Any available',
          candidatePractitionerIds: offering.map((p) => p.id),
        };
      }
      const person = people.find((p) => p.id === choice);
      return (person && optionForPractitioner(base, person)) || base;
    };
    const first = optionFor(firstBase, chosen[0]!);
    const extras = extrasBase.map((e, i) => ({
      ...e,
      option: optionFor(e.option, chosen[i + 1]!),
      variant: null,
      addonIds: [],
    }));
    setVisitPeople(chosen);
    setSelectedService(first);
    setSelectedVariant(null);
    setSelectedAddonIds([]);
    setSelectedSlot(null);
    setMultiServiceSegments(null);
    setMultiServiceError(null);
    setChainExtras(extras);
    const cursor = nextChainCursor(extras, 0);
    setChainCursor(cursor);
    if ((first.variants ?? []).length > 0) {
      goToStep('variant');
    } else if ((first.addonGroups ?? []).length > 0) {
      goToStep('addons');
    } else if (cursor) {
      goToStep('chain_options');
    } else {
      goToStep(firstWhenStep);
    }
    },
    [bookableCatalog, goToStep, firstWhenStep],
  );

  const continueFromVisitPeople = useCallback(() => {
    if (!selectedService || !visitPeople || visitPeople.length !== visitServiceIds.length) return;
    if (visitPeople.some((c) => !c)) return;
    applyVisitPeople(selectedService, chainExtras, visitPeople as string[]);
  }, [selectedService, visitPeople, visitServiceIds, chainExtras, applyVisitPeople]);

  const staffPickId = (pick: StaffPick) =>
    pick.kind === 'practitioner' ? pick.practitioner.id : ANY_AVAILABLE_PRACTITIONER_ID;

  /**
   * Staff-first, adding someone else (6.2): people who still offer something not in the visit and,
   * on a collective, whose business shares an address with every business already in it.
   */
  const staffForNextPerson = useMemo(() => {
    return nextVisitPerson(
      staffFirstGroups.map((g) => ({
        person: g.pick.kind === 'practitioner' ? g.pick.practitioner : null,
        services: g.picks.map((p) => ({ id: p.option.serviceId, name: p.option.serviceName })),
      })),
      bookableCatalog?.practitioners ?? [],
      isCollective,
    );
  }, [staffFirstGroups, bookableCatalog, isCollective]);

  /**
   * "Add a service with someone else" is offered once something is ticked for this person, while the
   * visit has room, and while someone else could still add a service to it (6.2).
   */
  const canAddSomeoneElse = (() => {
    if (!isStaffFirst || !staffPick || pendingServiceIds.length === 0) return false;
    if (pendingServiceIds.length + earlierVisitServiceIds.length >= MAX_SERVICES_PER_VISIT) return false;
    const inVisit = new Set([...earlierVisitServiceIds, ...pendingServiceIds]);
    const current = staffPickId(staffPick);
    return (bookableCatalog?.practitioners ?? []).some(
      (p) => p.id !== current && p.services.some((s) => !inVisit.has(s.id)),
    );
  })();

  /** The services ticked for this person join the visit, and the picker opens for the next person. */
  const addServiceWithSomeoneElse = useCallback(
    (picks: ServicePick[]) => {
      if (!staffPick || picks.length === 0) return;
      setStaffFirstGroups((prev) => [...prev, { pick: staffPick, picks }]);
      setPendingServiceIds([]);
      setPendingOverrides({});
      setStaffPick(null);
      setSelectedService(null);
      setChainExtras([]);
      setVisitPeople(null);
      goToStep('staff_pick');
    },
    [staffPick, goToStep],
  );

  /** Back from the picker part-way through a visit: the previous person's services, still ticked. */
  const backToPreviousPerson = useCallback(() => {
    const last = staffFirstGroups[staffFirstGroups.length - 1];
    if (!last) return;
    setStaffFirstGroups((prev) => prev.slice(0, -1));
    setStaffPick(last.pick);
    setPendingServiceIds(last.picks.map((p) => p.option.serviceId));
    const overrides: Record<string, number> = {};
    for (const p of last.picks) if (p.durationOverride != null) overrides[p.option.serviceId] = p.durationOverride;
    setPendingOverrides(overrides);
    goToStep('service');
  }, [staffFirstGroups, goToStep]);

  /**
   * Continue a staff-first visit of several people: services run in the order added, each person's
   * together (6.2). From here the path is service first's with a person per service: options per
   * service from its own person, then the times showing the whole plan.
   */
  const continueStaffFirstVisit = useCallback(
    (currentPicks: ServicePick[]) => {
      if (!staffPick) return;
      const groups = [...staffFirstGroups, { pick: staffPick, picks: currentPicks }];
      const all = groups.flatMap((g) => g.picks.map((p) => ({ ...p, person: staffPickId(g.pick) })));
      const [head, ...rest] = all;
      if (!head) return;
      setSelectedSlot(null);
      setMultiServiceSegments(null);
      setMultiServiceError(null);
      setDurationOverride(head.durationOverride);
      setRequireDeposit(false);
      setNeedsPractitionerStep(false);
      applyVisitPeople(
        head.option,
        rest.map((p) => ({ option: p.option, variant: null, addonIds: [], durationOverride: p.durationOverride })),
        all.map((p) => p.person),
      );
    },
    [staffPick, staffFirstGroups, applyVisitPeople],
  );

  const followOnGroups = useMemo(() => bookableCatalog?.follow_on_groups ?? [], [bookableCatalog]);

  /**
   * Whether a follow-on service can be booked in this flow (rule R2): someone the catalogue lists
   * offers it, or, for a column tapped on the calendar, that person does.
   */
  const followOnBookable = useCallback(
    (serviceId: string) =>
      (bookableCatalog?.practitioners ?? []).some(
        (p) =>
          (isStaffFirst || !scopedPractitionerId || p.id === scopedPractitionerId) &&
          p.services.some((svc) => svc.id === serviceId),
      ),
    [bookableCatalog, isStaffFirst, scopedPractitionerId],
  );

  const serviceNameOf = useCallback(
    (id: string) =>
      (bookableCatalog?.practitioners ?? []).flatMap((p) => p.services).find((svc) => svc.id === id)?.name ?? null,
    [bookableCatalog],
  );
  /** The visit with the follow-on picks in place, and the questions it raises. */
  const followOnState = (base: readonly string[], picks: Readonly<Record<string, readonly string[]>>) =>
    followOnVisit({ groups: followOnGroups, base, picks, bookable: followOnBookable, nameOf: serviceNameOf });

  /** A service picked on the follow-on step as a pick of the visit, as the list would have made it. */
  const followOnPickOf = useCallback(
    (serviceId: string): ServicePick | null => {
      const row =
        dedupeCatalogServices(bookableCatalog, serviceScopePractitionerId).find((r) => r.option.serviceId === serviceId) ??
        dedupeCatalogServices(bookableCatalog).find((r) => r.option.serviceId === serviceId);
      return row ? { option: row.option, durationOverride: null } : null;
    },
    [bookableCatalog, serviceScopePractitionerId],
  );

  /**
   * On a collective, the one business the booking is made at when it is not the signed-in one
   * (QA 2026-11-08 DEVICE-F4): staff booked, and created clients, at a partner without knowing. A
   * visit across businesses names each business in its own block instead.
   */
  const bookedAtVenueId = useMemo(() => {
    if (!isCollective || !selectedService) return null;
    const practitioners = catalogQuery.data?.practitioners ?? [];
    const segments = multiServiceSegments && multiServiceSegments.length > 1 ? multiServiceSegments : null;
    const venueIds = segments
      ? [...new Set(segments.map((s) => s.venueId).filter((v): v is string => Boolean(v)))]
      : (() => {
          const calendarId =
            selectedService.practitionerId === ANY_AVAILABLE_PRACTITIONER_ID
              ? selectedSlot?.practitioner_id
              : selectedService.practitionerId;
          const owner = practitioners.find((p) => p.id === calendarId)?.owning_venue_id;
          return owner ? [owner] : [];
        })();
    if (venueIds.length !== 1 || venueIds[0] === signedInVenueId) return null;
    return venueIds[0]!;
  }, [isCollective, selectedService, selectedSlot, multiServiceSegments, catalogQuery.data, signedInVenueId]);
  const bookedAtBusiness = useMemo(
    () => (bookedAtVenueId ? businessNameOf(bookedAtVenueId) : null),
    [bookedAtVenueId, businessNameOf],
  );

  /** A visit across businesses (only a collective's services span businesses): each with its money (7.1). */
  const visitParts = useMemo(
    () =>
      isCollective && multiServiceSegments && multiServiceSegments.length > 1
        ? visitBusinessParts(multiServiceSegments, businessNameOf)
        : null,
    [isCollective, multiServiceSegments, businessNameOf],
  );

  /**
   * The visit as the server books it (web codebase standards plan P4.2): each service's length,
   * price and what it asks for online come from the quote, on the review and the confirm step.
   * The chain is still laid out here (its starts are what the quote is asked about), and until the
   * quote is here, or on a server without it, the segments keep the figures worked out above. A
   * visit across businesses is not quoted.
   */
  const visitQuoteRequest: BookingQuoteRequest | null = useMemo(
    () =>
      multiServiceSegments && multiServiceSegments.length > 1 && selectedDate && !(visitParts && visitParts.length >= 2)
        ? {
            date: selectedDate,
            mode: 'visit' as const,
            source,
            staff_charge: { require_deposit: requireDeposit && source !== 'walk-in' },
            ...(ownerVenueId ? { owner_venue_id: ownerVenueId } : {}),
            ...(overriding ? { override_availability: true } : {}),
            items: visitQuoteItems(multiServiceSegments),
          }
        : null,
    [multiServiceSegments, selectedDate, visitParts, source, requireDeposit, ownerVenueId, overriding],
  );
  const { quote: visitQuote } = useBookingQuote(visitQuoteRequest);
  const quotedSegments = useMemo(
    () => (multiServiceSegments ? applyQuoteToSegments(multiServiceSegments, visitQuote) : null),
    [multiServiceSegments, visitQuote],
  );

  // Apply rebook bootstrap on mount (after catalog loads).
  const rebookApplyRef = useRef(false);
  useEffect(() => {
    if (rebookApplyRef.current || rebookApplied) return;

    void (async () => {
      const bootstrap = await readAndClearRebookBootstrap();
      if (!bootstrap) return;

      // Pre-fill guest details from the rebook payload.
      if (bootstrap.guest) {
        const g = bootstrap.guest;
        setGuest((prev) => ({
          ...prev,
          first_name: typeof g.firstName === 'string' ? g.firstName : '',
          last_name: typeof g.lastName === 'string' ? g.lastName : '',
          phone: typeof g.phone === 'string' ? g.phone : '',
          email: typeof g.email === 'string' ? g.email : '',
          // The rebooked client (web roles plan §5.6): sent as guest_id so the booking joins
          // them, with their stored phone and email when the form has none.
          guest_id: typeof g.guestId === 'string' && g.guestId ? g.guestId : undefined,
        }));
        setRebookContactReadOnly(true);
        setGuestPrefilled(true);
        // Rebooking a known guest is a returning guest.
        setReturningGuest(true);
      }

      // Pre-set initial date.
      if (bootstrap.initialDate && /^\d{4}-\d{2}-\d{2}$/.test(bootstrap.initialDate)) {
        setSelectedDate(bootstrap.initialDate);
        setMonthAnchor(bootstrap.initialDate);
      }

      // Pre-select service/variant/practitioner and jump ahead once catalog is ready.
      if (bootstrap.appointment) {
        const appt = bootstrap.appointment;
        const catalog = bookableCatalog;
        if (catalog) {
          const practitioner = catalog.practitioners.find((p) => p.id === appt.practitionerId);
          const service = practitioner?.services.find((s) => s.id === appt.serviceId);
          if (practitioner && service) {
            const row = dedupeCatalogServices(catalog, practitioner.id).find((s) => s.option.serviceId === service.id);
            if (row) setSelectedService(row.option);
            // Apply variant if present and valid.
            const resolvedVariant =
              appt.variantId && service.variants
                ? service.variants.find((v) => v.id === appt.variantId) ?? null
                : null;
            if (resolvedVariant) setSelectedVariant(resolvedVariant);
            // Apply duration override if it differs from natural duration.
            if (appt.durationMinutes != null && appt.durationMinutes !== service.duration_minutes) {
              setDurationOverride(appt.durationMinutes);
            }
            // A rebook knows BOTH answers, so it is service-first by definition
            // (web parity: `staffRebookBootstrap?.appointment` excludes the
            // reorder). Flipping here rather than at mount is forced by the
            // payload being read asynchronously; it happens before any step the
            // user could have acted on, and the jump below leaves no staff step
            // stranded behind them.
            setOrdering('service_first');
            setStaffPick(null);
            // A specific practitioner is known, so skip the practitioner step.
            // Land on the variant step when the service has variants but the
            // rebook variant didn't resolve; otherwise jump to date & time.
            const landOn: StepKey =
              (service.variants ?? []).length > 0 && !resolvedVariant ? 'variant' : 'date';
            // What goes with it is offered on the confirm step, not asked first.
            setWhen('full');
            setCurrentStepKey(landOn);
          }
        } else {
          // Catalog still loading — re-run when it arrives (deps include
          // bookableCatalog) instead of consuming the bootstrap now and
          // losing the appointment pre-select. The payload is cached by
          // readAndClearRebookBootstrap's module guard, so the re-read is safe.
          return;
        }
      }

      rebookApplyRef.current = true;
      setRebookApplied(true);
    })();
  }, [bookableCatalog, rebookApplied]);

  // Clean up the guard when the wizard unmounts so a subsequent navigation starts fresh.
  useEffect(() => {
    return () => {
      resetRebookBootstrapGuard();
    };
  }, []);

  useEffect(() => {
    if (guestPrefilled || !prefillGuestQuery.data) {
      return;
    }
    const profile = prefillGuestQuery.data.guest;
    // React 19 lint flags setState-in-effect, but seeding once on async prefill is exactly
    // what effects are for here — no external system to subscribe to, no derivable initial value.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGuest({
      first_name: profile.first_name ?? '',
      last_name: profile.last_name ?? '',
      phone: profile.phone ?? '',
      email: profile.email ?? '',
      // "Book" from the client's profile joins the booking to that client (sent as guest_id).
      ...(prefilledGuestId ? { guest_id: prefilledGuestId } : {}),
    });
    setGuestPrefilled(true);
    // Prefilled from an existing guest profile → returning guest.
    setReturningGuest(true);
  }, [prefillGuestQuery.data, guestPrefilled, prefilledGuestId]);

  /** On from the ticked services: the first leads and the rest follow, or a staff-first visit continues. */
  function proceedFromPicks(picks: ServicePick[], held = false) {
    const [first, ...rest] = picks;
    if (!first) return;
    if (staffFirstGroups.length > 0) {
      continueStaffFirstVisit(picks);
      return;
    }
    // Remember the pills so "Change services" brings them back.
    const overrides: Record<string, number> = {};
    for (const p of picks) {
      if (p.durationOverride != null) overrides[p.option.serviceId] = p.durationOverride;
    }
    setPendingOverrides(overrides);
    chooseService(
      first.option,
      first.durationOverride,
      rest.map((p) => ({
        option: p.option,
        variant: null,
        addonIds: [],
        durationOverride: p.durationOverride,
      })),
      false,
      held,
    );
  }

  /** What goes with these services, as an offer staff can pass by (AD-2), or null. */
  function followOnOfferFor(picks: ServicePick[], from: 'service' | 'confirm') {
    if (followOnGroups.length === 0 || picks.length === 0) return null;
    const ids = picks.map((p) => p.option.serviceId);
    const base = isStaffFirst ? [...earlierVisitServiceIds, ...ids] : ids;
    if (base.length >= MAX_SERVICES_PER_VISIT) return null;
    const text = followOnSuggestion(followOnState(base, {}).sections, serviceNameOf);
    if (!text) return null;
    return {
      text,
      onOpen: () => {
        setFollowOnBase({ from, ids: base, picks });
        setFollowOnPicks({});
        goToStep('follow_on');
      },
    };
  }

  /** Done on the follow-on step: the picks join the visit, each after its trigger (R5). */
  function finishFollowOnStep() {
    if (!followOnBase) return;
    const { visit } = followOnState(followOnBase.ids, followOnPicks);
    // Nothing added: the booking stands as it was.
    if (followOnBase.from === 'confirm' && visit.length === followOnBase.ids.length) {
      setFollowOnBase(null);
      goToStep('confirm');
      return;
    }
    const current = visit.filter((id) => !earlierVisitServiceIds.includes(id));
    const pickOf = (id: string) => followOnBase.picks.find((p) => p.option.serviceId === id) ?? followOnPickOf(id);
    const picks = current.map(pickOf).filter((p): p is ServicePick => p !== null);
    // Staff-first with a named person: a pick they do not do goes to the next person, through the
    // same path as "Add a service with someone else" (web plan 4.3), ticked on their list.
    if (isStaffFirst && staffPick?.kind === 'practitioner') {
      const person = staffPick.practitioner;
      const mine = picks.filter(
        (p) => followOnBase.ids.includes(p.option.serviceId) || person.services.some((svc) => svc.id === p.option.serviceId),
      );
      const others = picks.filter((p) => !mine.includes(p));
      if (others.length > 0 && mine.length > 0) {
        setFollowOnBase(null);
        setFollowOnPicks({});
        setCarriedServiceIds(others.map((p) => p.option.serviceId));
        addServiceWithSomeoneElse(mine);
        return;
      }
    }
    setPendingServiceIds(picks.map((p) => p.option.serviceId));
    // Added from the confirm screen: the time stands, as it does for "Add another service".
    const held = followOnBase.from === 'confirm' && selectedDate !== null && selectedSlot !== null;
    if (held) {
      setPin({ date: selectedDate, time: selectedSlot.start_time.slice(0, 5) });
      keepPeople(visitServiceIds, visitPeople, selectedService?.practitionerId);
    }
    proceedFromPicks(picks, held);
  }

  /** The visit's services as the picker would have ticked them, to add to it from the confirm step. */
  const visitPicks = (): ServicePick[] =>
    visitAsks.map((ask) => ({
      option: followOnPickOf(ask.option.serviceId)?.option ?? ask.option,
      durationOverride: ask.durationOverride,
    }));

  /** "Someone else": the same services with whoever is chosen, at the same time if they are free. */
  const chooseSomeoneElse = () => {
    const rows = dedupeCatalogServices(bookableCatalog);
    const [first, ...rest] = visitAsks.map((ask) => ({
      option: rows.find((row) => row.option.serviceId === ask.option.serviceId)?.option ?? ask.option,
      variant: null,
      addonIds: [],
      durationOverride: ask.variant ? null : ask.durationOverride,
    }));
    if (!first) return;
    setScopeDropped(true);
    chooseService(first.option, first.durationOverride, rest, true);
  };
  /** Someone other than the tapped person offers every service of the visit between them. */
  const othersOffer =
    scopedPractitionerId !== null &&
    !isStaffFirst &&
    visitServiceIds.every((id) =>
      (bookableCatalog?.practitioners ?? []).some((p) => p.id !== scopedPractitionerId && offersService(p, id)),
    );

  const handleBack = () => {
    checkToken.current += 1;
    // The follow-on step: back to the page that offered it, with the services as they were.
    if (currentStepKey === 'follow_on') {
      if (followOnBase) setPendingServiceIds(followOnBase.picks.map((p) => p.option.serviceId));
      setFollowOnBase(null);
      setFollowOnPicks({});
      goToStep(followOnBase?.from ?? 'service');
      return;
    }
    // A typed time: back to the day's list. Finding who is free: back to where Start Now was.
    if (currentStepKey === 'time' && anyTime) {
      setAnyTime(false);
      return;
    }
    if (currentStepKey === 'start_now') {
      walkIn.clear();
      goToStep(walkInFrom);
      return;
    }
    // Multi-service review → drop back to slot selection, discarding the chain
    // (web parity; replaces the step's own former "Back" control).
    if (currentStepKey === 'multi_service') {
      setMultiServiceSegments(null);
      setMultiServiceError(null);
      if (when !== 'pinned') {
        goToStep('time');
        return;
      }
    }
    // Staff-first, choosing the next person: back to the previous person's services (6.2).
    if (currentStepKey === 'staff_pick' && staffFirstGroups.length > 0) {
      backToPreviousPerson();
      return;
    }
    // A person per service: back to the one-person list it was opened from, or to the services.
    if (currentStepKey === 'visit_people') {
      setVisitPeople(null);
      goToStep(needsPractitionerStep ? 'practitioner' : 'service');
      return;
    }
    const index = steps.indexOf(currentStepKey);
    if (index <= 0) {
      router.back();
      return;
    }
    // The check on a known time is not a page to go back to: it would only bring them here again.
    const previous = steps.slice(0, index).filter((key) => key !== 'slot_check').pop();
    if (previous) setCurrentStepKey(previous);
  };

  // "Book another" — front-desk staff take back-to-back bookings, so reset the
  // wizard to a clean step `service` state instead of navigating away (which
  // would unmount the whole flow). Clears every per-booking selection plus the
  // guest and returning/rebook flags; date + month + source fall back to their
  // initial defaults so the next booking starts exactly like a fresh open.
  /** Nothing chosen: the service and everything asked because of it. Dates, client and type stay. */
  const clearChoices = useCallback(() => {
    forgetPeople();
    setSelectedService(null);
    setNeedsPractitionerStep(false);
    setSelectedSlot(null);
    setSelectedVariant(null);
    setSelectedAddonIds([]);
    setDurationOverride(null);
    setMultiServiceSegments(null);
    setMultiServiceError(null);
    setPendingServiceIds([]);
    setPendingOverrides({});
    setChainExtras([]);
    setChainCursor(null);
    setVisitPeople(null);
    setFollowOnBase(null);
    setFollowOnPicks({});
  }, [forgetPeople]);

  /**
   * Tick or untick "Override availability". Ticking keeps what is chosen (every
   * choice is still bookable); unticking clears every choice, since a person,
   * service, date or time the engine would not offer must not survive with the
   * override off, and returns to the first step (web #187, §9).
   */
  const toggleAvailabilityOverride = useCallback(
    (next: boolean) => {
      setAvailabilityOverride(next);
      setOverrideWarnings(null);
      setOverrideError(null);
      setMultiServiceError(null);
      setAnyTime(false);
      if (next) return;
      clearChoices();
      setStaffFirstGroups([]);
      setStaffPick(null);
      setCarriedServiceIds([]);
      setCurrentStepKey(isStaffFirst ? 'staff_pick' : 'service');
    },
    [isStaffFirst, clearChoices],
  );

  /** Everyone in the visit is chosen, so a time can be booked over what they are doing (web #187). */
  const everyoneNamed = perServiceActive
    ? (visitPeople ?? []).every((c) => c !== ANY_AVAILABLE_PRACTITIONER_ID)
    : selectedService?.practitionerId !== ANY_AVAILABLE_PRACTITIONER_ID;

  /**
   * Books a time whatever is in the way: the tick box's typed time, the tapped time, or one inside
   * the notice period (UX audit AD-7). Checked ONCE per service through the dry run, so staff see
   * what it overrides before they save (web `continueWithOverrideTime`).
   */
  const bookAnyway = async (choice: AppointmentSlot | string) => {
    const slot = typeof choice === 'string' ? slotAt(choice) : choice;
    if (!slot || !selectedDate) return;
    if (selectedDate < today) {
      setOverrideError(AVAILABILITY_OVERRIDE_PAST_DATE_ERROR);
      goToTime();
      return;
    }
    const chain = buildChainFromSlot(slot);
    if (!chain) return;
    setOverrideChecking(true);
    setOverrideError(null);
    setMultiServiceError(null);
    let failed: string | null = null;
    checkToken.current += 1;
    const mine = checkToken.current;
    try {
      const answer = await dryRun(chain, selectedDate, { named: chain.length > 1 || availabilityOverride });
      if (checkToken.current !== mine) return;
      if (answer.ok) {
        setPin({ date: selectedDate, time: slot.start_time.slice(0, 5) });
        goOnWithSlot(slot, answer.warnings, chain);
      } else failed = answer.error;
    } catch (e) {
      failed = e instanceof ApiError ? e.message : 'Could not check this time. Try again.';
    } finally {
      setOverrideChecking(false);
    }
    if (failed && checkToken.current === mine) {
      setOverrideError(failed);
      goToTime();
    }
  };

  /** The booking this run made: the confirmation shows, and the back arrow goes. */
  const [createdBookingId, setCreatedBookingId] = useState<string | null>(null);

  const resetWizard = useCallback(() => {
    setCreatedBookingId(null);
    clearChoices();
    setOverrideWarnings(null);
    setOverriddenStart(null);
    setOverrideError(null);
    setWalkInLine(null);
    // The tapped slot was this booking's: the next one starts from the service, with anyone.
    setPin(null);
    setWhen('full');
    setPinDropped(false);
    setScopeDropped(true);
    setPickMany(false);
    setAnyTime(false);
    setRequireDeposit(false);
    setReturningGuest(false);
    setGuest(EMPTY_GUEST);
    // Mark the deep-link prefill CONSUMED (true, not false) so the prefill
    // effect doesn't immediately re-seed the previous guest over the cleared
    // form when "Book another" was reached from a `?guestId=` deep link.
    setGuestPrefilled(true);
    setRebookContactReadOnly(false);
    setStaffFirstGroups([]);
    setCarriedServiceIds([]);
    setSelectedDate(calendarDateInTimeZone(new Date(), timeZone));
    setMonthAnchor(calendarDateInTimeZone(new Date(), timeZone));
    setSource(isWalkInIntent ? 'walk-in' : 'phone');
    // Back to the FIRST step of whichever ordering this session is running.
    setStaffPick(null);
    setCurrentStepKey(isStaffFirst ? 'staff_pick' : 'service');
  }, [isWalkInIntent, timeZone, isStaffFirst, clearChoices]);

  const handleBookingCreated = (bookingId: string) => {
    setCreatedBookingId(bookingId);
    // Non-PII funnel completion: how the booking was created, not who for.
    track(ANALYTICS_EVENTS.createBookingCompleted, {
      mode: 'appointment',
      source,
      hasVariant: !!selectedVariant,
      addonCount: selectedAddonIds.length,
    });
    onCreated(bookingId);
  };

  // Resolve the active step against prerequisites — never render a step whose
  // inputs are missing (e.g. after the steps array changed). Falls back to the
  // earliest step that supplies the missing prerequisite.
  let activeKey: StepKey = currentStepKey;
  if (!steps.includes(activeKey)) {
    activeKey = steps[0] ?? 'service';
  }
  if (isStaffFirst && !staffPick && activeKey !== 'staff_pick') {
    // The service list is scoped to the chosen person, so it has nothing to show
    // until there is one.
    activeKey = 'staff_pick';
  } else if (activeKey === 'follow_on') {
    if (!followOnBase) activeKey = 'service';
  } else if (activeKey !== 'service' && activeKey !== 'staff_pick' && !selectedService) {
    activeKey = 'service';
  } else if ((activeKey === 'confirm' || activeKey === 'multi_service') && !selectedSlot) {
    activeKey = when === 'full' && selectedDate ? 'time' : firstWhenStep;
  } else if (activeKey === 'time' && !selectedDate) {
    activeKey = 'date';
  } else if (activeKey === 'chain_options' && !chainCursor) {
    activeKey = firstWhenStep;
  }

  const stepNumber = Math.max(0, steps.indexOf(activeKey));
  // The indicator counts PHASES, not steps: the step list grows as choices are
  // made, and a denominator that grows under the reader is worse than none
  // (see `appointmentWizardPhase`). `stepNumber` still drives the back arrow,
  // which walks real steps.
  const phaseIndex = appointmentWizardPhase(activeKey);
  // Past the first step the header arrow steps back a page; on step one it's
  // hidden so only the ✕ leaves the form.
  // Not once the booking exists: back would reopen its filled-in details, one tap from a duplicate.
  // "Book another" starts afresh instead.
  const canGoBack =
    (stepNumber > 0 || (activeKey === 'staff_pick' && staffFirstGroups.length > 0)) && createdBookingId === null;
  const selectedAddons = addonGroups
    .flatMap((group) => group.addons)
    .filter((addon) => selectedAddonIds.includes(addon.id));

  // Month availability for the date picker — hook runs unconditionally (before
  // the early returns below), gated via `enabled`.
  const [monthYear, monthMonth] = monthAnchor.split('-').map(Number);
  const monthQuery = useMonthAvailability({
    serviceId: selectedService?.serviceId ?? null,
    practitionerId: selectedService?.practitionerId ?? null,
    candidatePractitionerIds: selectedService?.candidatePractitionerIds,
    year: monthYear ?? new Date().getFullYear(),
    month: monthMonth ?? 1,
    variantId: selectedVariant?.id ?? null,
    addonIds: selectedAddonIds,
    // A multi-service visit asks the month for one block of the whole span.
    durationMinutes: chainSpanForMonth ?? durationOverride,
    ownerVenueId,
    // A phone booking's month greys the dates the guest's rules rule out, as its save does (SCH-F15).
    source,
    // No availability calls at all with the override on: every date from today is open.
    enabled: activeKey === 'date' && !!selectedService && !availabilityOverride,
  });
  const { monthDays, checking: checkingDays } = useVisitMonthFilter({
    venueId, practitionerId: selectedService?.practitionerId ?? null, chain: serviceChainParam, perServiceActive,
    people: visitPeople, monthDates: monthQuery.data?.available_dates, today, source,
    enabled: activeKey === 'date' && !availabilityOverride,
  });
  const availableDates = !availabilityOverride && monthDays ? new Set(monthDays) : null;
  // First bookable date in the loaded month (>= today): the auto-advance lands on it and it gates
  // "Continue", as the web flow opens on the first day the engine can fit the service.
  const firstAvailableDate = useMemo(() => {
    if (!monthDays) return null;
    const future = monthDays.filter((d) => d >= today).sort();
    return future[0] ?? null;
  }, [monthDays, today]);
  // True once the month has loaded and the current selection is not bookable —
  // either the default (today) on a no-availability day, or after a month change.
  const selectedDateUnavailable =
    availableDates !== null && (!selectedDate || !availableDates.has(selectedDate));

  // When the month's availability arrives and the current pick isn't bookable,
  // auto-advance to the first open date IN THIS month (never a date the user
  // can't see). If the month has none, leave the selection so the empty-state
  // hint shows and "Continue" stays gated; the user navigates months and this
  // re-runs. Web parity: open on the first day the service can be booked.
  useEffect(() => {
    if (activeKey !== 'date') return;
    // Only auto-advance the UNTOUCHED default (today). Once `selectedDate` is
    // anything else — whether the user tapped it or a prior auto-advance landed
    // it — never silently move it again, otherwise browsing to a month where
    // that date isn't bookable would clobber the user's pick.
    if (selectedDate !== today) return;
    if (!selectedDateUnavailable) return;
    if (!firstAvailableDate) return;
    if (firstAvailableDate === selectedDate) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedDate(firstAvailableDate);
    setSelectedSlot(null);
  }, [activeKey, selectedDateUnavailable, firstAvailableDate, selectedDate, today]);

  /**
   * What the New booking screen needs to know before it lets this go (UX audit AD-1). A client or a
   * service filled in for staff (from a client's page, or a rebook) is not work they would lose.
   */
  useReportBookingForm(
    groupMode
      ? null
      : {
          started:
            createdBookingId === null &&
            (selectedService !== null || pendingServiceIds.length > 0 || staffFirstGroups.length > 0) &&
            !(rebookApplied && !selectedSlot),
          back: canGoBack ? handleBack : null,
        },
  );

  if (!venueId) return null;

  // View only and Hidden (§5.11) with no calendar of their own among these: say so, rather than
  // offer services that could only be booked on someone else's calendar.
  const noBookableCalendar =
    diary.restricted &&
    !!catalogQuery.data &&
    catalogQuery.data.practitioners.length > 0 &&
    (bookableCatalog?.practitioners.length ?? 0) === 0;
  if (noBookableCalendar) {
    return (
      <View style={styles.container}>
        <BookingWizardHeader canGoBack={canGoBack} onBack={handleBack} />
        <EmptyState
          title={ROLES_COPY['diary.no_calendar.title']}
          message={
            (diary.writable?.size ?? 0) === 0 ? ROLES_COPY['diary.no_calendar'] : ROLES_COPY['diary.none_here']
          }
        />
      </View>
    );
  }

  // Group mode hands off entirely to the self-contained group sub-flow. It owns
  // its own state machine + create call; exiting returns to the single flow.
  if (groupMode) {
    return (
      <GroupBookingFlow
        catalog={bookableCatalog}
        venueId={venueId}
        timeZone={timeZone}
        anyAvailableEnabled={anyAvailableEnabled}
        servicesLayout={servicesLayout}
        ownerVenueId={ownerVenueId}
        // In the collective form `ownerVenueId` is the COLLECTIVE: the group works out the member
        // business it is at from its calendars, as the single booking does.
        collectiveForm={isCollective}
        signedInVenueId={signedInVenueId ?? null}
        businessNameOf={isCollective ? businessNameOf : undefined}
        source={source}
        phoneDefaultCountry={phoneDefaultCountry}
        onCreated={(bookingId) => onCreated(bookingId)}
        onExitGroup={() => setGroupMode(false)}
      />
    );
  }

  /** What the day's times are asked for: the time step and the check on a known time ask the same. */
  const dayTimes =
    selectedService && selectedDate
      ? {
          addonIds: selectedAddonIds,
          candidatePractitionerIds: selectedService.candidatePractitionerIds,
          date: selectedDate,
          durationMinutes: durationOverride,
          ownerVenueId,
          practitionerId: selectedService.practitionerId,
          serviceId: selectedService.serviceId,
          variantId: selectedVariant?.id ?? null,
          venueId,
          chain: serviceChainParam,
          source,
          timeZone,
          minBookingNoticeHours: bookingWindow.minNoticeHours,
          allowSameDayBooking: bookingWindow.allowSameDay,
        }
      : null;
  const personNamed = (id: string | null) => bookableCatalog?.practitioners.find((p) => p.id === id)?.name ?? null;
  const spansPeople = (multiServiceSegments ?? []).some((s) => s.practitionerId !== multiServiceSegments![0]!.practitionerId);
  const choosing = appointmentWizardPhase(activeKey) === 0;
  /** When the booking is: known before the service from a tapped slot, and again at the end. */
  const slotBar =
    createdBookingId !== null
      ? null
      : activeKey === 'confirm' && selectedSlot && selectedDate
        ? {
            date: selectedDate,
            time: selectedSlot.start_time,
            person: spansPeople ? null : (personNamed(selectedSlot.practitioner_id) ?? selectedSlot.practitioner_name),
            onChange: () => {
              setMultiServiceSegments(null);
              setAnyTime(false);
              goToTime();
            },
          }
        : choosing && pin && when === 'pinned'
          ? {
              ...pin,
              person: staffPick?.kind === 'practitioner' ? staffPick.practitioner.name : personNamed(scopedPractitionerId),
              onChange: () => {
                setWhen('full');
                if (activeKey !== 'service') return;
                setPinDropped(true);
                setScopeDropped(true);
              },
            }
          : null;
  const pickOne = slotBar !== null && !pickMany && !isStaffFirst;

  return (
    <View style={styles.container}>
      <BookingWizardHeader canGoBack={canGoBack} onBack={handleBack} />
      {slotBar && choosing ? null : (
        <WizardStepIndicator currentStep={phaseIndex} labels={[...APPOINTMENT_WIZARD_PHASES]} />
      )}
      {slotBar ? <BookingSlotBar {...slotBar} /> : null}
      {pinDropped && pin && activeKey === 'service' ? (
        <DroppedSlotLine
          {...pin}
          person={personNamed(prefilledPractitionerId)}
          onUse={() => {
            setPinDropped(false);
            setScopeDropped(false);
            setSelectedDate(pin.date);
            setWhen('pinned');
            setPendingServiceIds([]);
          }}
        />
      ) : null}

      {activeKey === 'staff_pick' ? (
        <StaffPickerStep
          catalog={bookableCatalog}
          isLoading={catalogQuery.isLoading}
          isError={catalogQuery.isError}
          errorMessage={
            catalogQuery.error instanceof ApiError
              ? catalogQuery.error.message
              : catalogQuery.error?.message
          }
          onRetry={() => void catalogQuery.refetch()}
          // No engine to pick for you while the override is on (web #187).
          allowAnyAvailable={anyAvailableEnabled && !availabilityOverride}
          nextPerson={staffForNextPerson}
          overrideToggle={
            <AvailabilityOverrideToggle
              checked={availabilityOverride}
              onChange={toggleAvailabilityOverride}
            />
          }
          selectedPractitionerId={
            staffPick?.kind === 'practitioner'
              ? staffPick.practitioner.id
              : staffPick?.kind === 'any'
                ? ANY_AVAILABLE_PRACTITIONER_ID
                : null
          }
          onSelect={(practitioner) => {
            // A different person offers a different catalogue, so nothing chosen
            // under the previous one may survive.
            setStaffPick(practitioner ? { kind: 'practitioner', practitioner } : { kind: 'any' });
            clearChoices();
            // Follow-on picks the previous person does not do arrive ticked, where this person does them.
            setPendingServiceIds(
              carriedServiceIds.filter(
                (id) => !practitioner || practitioner.services.some((svc) => svc.id === id),
              ),
            );
            setCarriedServiceIds([]);
            setRequireDeposit(false);
            goToStep('service');
          }}
        />
      ) : null}

      {activeKey === 'service' ? (
        <>
          <ServicePickerStep
          catalog={bookableCatalog}
          layout={servicesLayout}
          defaultPractitionerId={serviceScopePractitionerId}
          errorMessage={
            catalogQuery.error instanceof ApiError
              ? catalogQuery.error.message
              : catalogQuery.error?.message
          }
          isError={catalogQuery.isError}
          isLoading={catalogQuery.isLoading}
          onRetry={() => void catalogQuery.refetch()}
          selectedServiceId={selectedService?.serviceId ?? null}
          initialDurationOverride={durationOverride}
          overrideAvailability={availabilityOverride}
          // On a service-first venue this is the first step, so the tick box lives here.
          overrideToggle={
            !isStaffFirst ? (
              <AvailabilityOverrideToggle
                checked={availabilityOverride}
                onChange={toggleAvailabilityOverride}
              />
            ) : undefined
          }
          // Tick every service first (web 2026-09-02); the times then come from
          // the chain route, only where the whole visit fits with one person.
          // From a tapped slot the time is known, so a tap on the service goes straight on (AD-2).
          selectionMode={pickOne ? 'single' : 'multi'}
          selectedServiceIds={pendingServiceIds}
          initialDurationOverrides={pendingOverrides}
          // Staff-first, a visit of several people (6.2): what earlier people have is not listed
          // again, and the visit's cap counts it.
          excludedServiceIds={earlierVisitServiceIds}
          maxPicks={MAX_SERVICES_PER_VISIT - earlierVisitServiceIds.length}
          onAddSomeoneElse={canAddSomeoneElse ? addServiceWithSomeoneElse : undefined}
          onToggleService={(option) =>
            setPendingServiceIds((prev) =>
              prev.includes(option.serviceId)
                ? prev.filter((id) => id !== option.serviceId)
                : [...prev, option.serviceId],
            )
          }
          onClearSelection={() => {
            setPendingServiceIds([]);
            setPendingOverrides({});
          }}
          onContinueSelection={(picks) => {
            if (!picks[0]) return;
            setFollowOnBase(null);
            proceedFromPicks(picks);
          }}
          followOnOffer={(picks) => followOnOfferFor(picks, 'service')}
          onSelect={(option, customDuration) => {
            setFollowOnBase(null);
            setPendingServiceIds([option.serviceId]);
            proceedFromPicks([{ option, durationOverride: customDuration }]);
          }}
        />
          {pickOne ? (
            <Button
              label="Choose more than one service"
              variant="ghost"
              size="sm"
              onPress={() => setPickMany(true)}
            />
          ) : null}
          <Button
            label="Book for a group"
            variant="secondary"
            onPress={() => setGroupMode(true)}
            style={styles.groupButton}
          />
        </>
      ) : null}

      {activeKey === 'follow_on' && followOnBase ? (
        <FollowOnFlowStep
          {...followOnState(followOnBase.ids, followOnPicks)}
          catalog={bookableCatalog}
          picks={followOnPicks}
          onChangePicks={setFollowOnPicks}
          person={isStaffFirst && staffPick?.kind === 'practitioner' ? staffPick.practitioner : null}
          onContinue={finishFollowOnStep}
        />
      ) : null}

      {activeKey === 'practitioner' && selectedService ? (
        <PractitionerStep
          practitioners={servicePractitioners}
          serviceOption={selectedService}
          allowAnyAvailable={anyAvailableEnabled && !availabilityOverride}
          overrideAvailability={availabilityOverride}
          durationOverride={durationOverride}
          extraServices={chainExtras.map((e) => ({ serviceId: e.option.serviceId, serviceName: e.option.serviceName }))}
          onSelect={(option) => {
            setVisitPeople(null);
            setSelectedService(option);
            // The practitioner-specific option can carry different variants
            // and add-on groups — clear dependent picks so stale selections
            // never ride along into the new flow.
            setSelectedVariant(null);
            setSelectedAddonIds([]);
            setSelectedSlot(null);
            if ((option.variants ?? []).length > 0) {
              goToStep('variant');
            } else if ((option.addonGroups ?? []).length > 0) {
              goToStep('addons');
            } else if (chainCursor) {
              goToStep('chain_options');
            } else {
              goToStep(firstWhenStep);
            }
          }}
        />
      ) : null}

      {activeKey === 'visit_people' && selectedService && visitPeople ? (
        <VisitPeopleStep
          services={[
            { serviceId: selectedService.serviceId, serviceName: selectedService.serviceName },
            ...chainExtras.map((e) => ({ serviceId: e.option.serviceId, serviceName: e.option.serviceName })),
          ]}
          people={bookableCatalog?.practitioners ?? []}
          choices={visitServiceIds.map((_, i) => visitPeople[i] ?? null)}
          isCollective={isCollective}
          // No engine to pick for you while the override is on (web #187).
          allowAnyAvailable={anyAvailableEnabled && !availabilityOverride}
          onChoose={chooseVisitPerson}
          onFillOnly={setVisitPeople}
          onContinue={continueFromVisitPeople}
          onChangeServices={() => {
            setVisitPeople(null);
            changeServices();
          }}
        />
      ) : null}

      {activeKey === 'chain_options' && chainCursor ? (
        <ChainOptionsStep
          extras={chainExtras}
          cursor={chainCursor}
          onUpdate={(index, patch) =>
            setChainExtras((prev) => prev.map((e, i) => (i === index ? { ...e, ...patch } : e)))
          }
          onMove={(next) => {
            setChainCursor(next);
            if (!next) advanceFrom('chain_options');
          }}
        />
      ) : null}

      {activeKey === 'variant' && selectedService ? (
        <VariantStep
          serviceName={selectedService.serviceName}
          variants={serviceVariants}
          selected={selectedVariant}
          initialDurationOverride={durationOverride}
          onSelect={(variant) => {
            setSelectedVariant(variant);
            setSelectedSlot(null);
          }}
          onContinue={(customDuration) => {
            setDurationOverride(customDuration);
            advanceFrom('variant');
          }}
        />
      ) : null}

      {activeKey === 'addons' ? (
        <AddonsStep
          serviceName={selectedService?.serviceName}
          groups={addonGroups}
          value={selectedAddonIds}
          onChange={setSelectedAddonIds}
          onContinue={() => advanceFrom('addons')}
        />
      ) : null}

      {activeKey === 'date' ? (
        <MonthDatePicker
          monthAnchor={monthAnchor}
          onChangeMonth={setMonthAnchor}
          today={today}
          selectedDate={selectedDate}
          onSelectDate={(iso) => {
            setSelectedDate(iso);
            setSelectedSlot(null);
          }}
          availableDates={availableDates}
          isLoading={!availabilityOverride && (monthQuery.isLoading || monthQuery.isFetching || checkingDays)}
          isError={monthQuery.isError}
          errorMessage={
            monthQuery.error instanceof ApiError ? monthQuery.error.message : undefined
          }
          onRetry={() => void monthQuery.refetch()}
          canContinue={!selectedDateUnavailable}
          onContinue={() => advanceFrom('date')}
          weekShortcuts
          source={source}
          timeZone={timeZone}
          // The override covers "now": pick it on the time step.
          onStartNow={availabilityOverride ? undefined : startWalkInNow}
        />
      ) : null}

      {activeKey === 'slot_check' && selectedService && pin ? (
        availabilityOverride ? (
          <OverrideCheckStep time={pin.time} onCheck={() => void bookAnyway(pin.time)} />
        ) : (
          <SlotCheckStep {...dayTimes!} time={pin.time} onFree={goOnWithSlot} onChooseTime={goToTime} />
        )
      ) : null}

      {activeKey === 'start_now' && walkIn.step ? (
        <WalkInPersonStep
          step={walkIn.step}
          busy={walkIn.choosing}
          error={walkIn.error}
          onChoose={walkIn.choose}
          onRetry={walkIn.retry}
        />
      ) : null}

      {activeKey === 'time' && dayTimes && (when === 'time' || othersOffer) ? (
        <OtherSlotChoices
          onAnotherDay={() => {
            setWhen('full');
            goToStep('date');
          }}
          onSomeoneElse={othersOffer ? chooseSomeoneElse : undefined}
        />
      ) : null}
      {activeKey === 'time' && dayTimes && selectedService && (availabilityOverride || anyTime) ? (
        <OverrideTimeStep
          date={dayTimes.date}
          minutes={overrideMinutes}
          onChangeMinutes={(next) => {
            setOverrideMinutes(next);
            setOverrideError(null);
          }}
          onContinue={() => void bookAnyway(minutesToTime(overrideMinutes))}
          checking={overrideChecking}
          errorMessage={overrideError ?? multiServiceError}
        />
      ) : activeKey === 'time' && dayTimes && selectedService ? (
        <>
          {/* The review's services changed and no longer fit at the visit's
              start (G22): say so above the times. */}
          {multiServiceError ? (
            <Text variant="bodySmall" tone="danger" testID="chain-times-again">
              {multiServiceError}
            </Text>
          ) : null}
          <TimeSlotStep
            {...dayTimes}
            onContinue={() => {
              if (!selectedSlot) return;
              setPin({ date: dayTimes.date, time: selectedSlot.start_time.slice(0, 5) });
              goOnWithSlot(selectedSlot);
            }}
            onSelectSlot={pickSlot}
            preferredTime={pin?.date === dayTimes.date ? pin.time : null}
            selectedSlot={selectedSlot}
            startNow={source === 'walk-in' && dayTimes.date === today}
            onStartNow={startWalkInNow}
            tapped={
              pin?.date === dayTimes.date && (timeWasTapped || pin.time !== prefilledTime)
                ? {
                    time: pin.time,
                    person: everyoneNamed && !perServiceActive ? personNamed(selectedService.practitionerId) : null,
                    service: selectedService.serviceName,
                    explain: everyoneNamed
                      ? async () => {
                          const slot = slotAt(pin.time);
                          const chain = slot && buildChainFromSlot(slot);
                          if (!chain) return { ok: true, warnings: [] };
                          const answer = await dryRun(chain, dayTimes.date);
                          return answer.ok && source === 'walk-in'
                            ? { ok: true, warnings: blockingWarnings(answer.warnings) }
                            : answer;
                        }
                      : undefined,
                  }
                : null
            }
            onBookAnyway={(choice) => void bookAnyway(choice)}
            onAnyTime={everyoneNamed ? () => setAnyTime(true) : undefined}
            bookAnywayBusy={overrideChecking}
            bookAnywayError={overrideError}
          />
        </>
      ) : null}

      {activeKey === 'multi_service' && multiServiceSegments && multiServiceSegments.length > 0 ? (
        <MultiServiceReviewStep
          segments={quotedSegments ?? multiServiceSegments}
          date={selectedDate}
          visitPractitioner={visitPractitioner}
          onChangeServices={changeServices}
          onRemoveSegment={(index) => void removeServiceFromChain(index)}
          onContinue={() => advanceFrom('multi_service')}
          errorMessage={multiServiceError}
          overrideWarnings={overriding ? (overrideWarnings ?? []) : null}
          isWalkIn={source === 'walk-in'}
          businessNameOf={isCollective ? businessNameOf : undefined}
        />
      ) : null}

      {activeKey === 'confirm' && selectedService && selectedDate && selectedSlot ? (
        <ConfirmStep
          addons={selectedAddons}
          date={selectedDate}
          timeZone={timeZone}
          durationOverride={durationOverride}
          guest={guest}
          onSuccess={handleBookingCreated}
          onConfirmed={setCreatedBookingId}
          onBookAnother={resetWizard}
          ownerVenueId={ownerVenueId}
          // "Any available": quote the person the time gave, not the first person listed (APP-6).
          {...(selectedService.practitionerId === ANY_AVAILABLE_PRACTITIONER_ID
            ? anyAvailableAsAssigned(
                selectedService,
                selectedVariant,
                selectedSlot.practitioner_id,
                bookableCatalog?.practitioners ?? [],
              )
            : { service: selectedService, variant: selectedVariant })}
          slot={selectedSlot}
          source={source}
          requireDeposit={requireDeposit}
          onChangeRequireDeposit={setRequireDeposit}
          staffNotes={calendarNotice.notes}
          noCardPayments={calendarNotice.noCards}
          businessParts={visitParts}
          bookedAtBusiness={bookedAtBusiness}
          // In the collective form `ownerVenueId` is the COLLECTIVE: the card line answers for the
          // member the booking is at (none when it is the signed-in business), 2026-11-19.
          bookingVenueId={isCollective ? bookedAtVenueId : (ownerVenueId ?? bookedAtVenueId)}
          collectiveForm={isCollective}
          signedInVenueId={signedInVenueId ?? null}
          noCardVenueIds={calendarNotice.noCardVenueIds}
          returningGuest={returningGuest}
          phoneDefaultCountry={phoneDefaultCountry}
          venueId={venueId}
          collectClientAddress={selectedService?.locationType === 'client_address'}
          multiServiceSegments={
            quotedSegments && quotedSegments.length > 1 ? quotedSegments : null
          }
          overrideAvailability={overriding}
          validateClient={() => guestFormRef.current?.validate() ?? true}
          clientForm={
            <GuestDetailsForm
              ref={guestFormRef}
              title="Client"
              collapsePicked
              isWalkIn={source === 'walk-in'}
              onChange={setGuest}
              onPickExistingContact={() => setReturningGuest(true)}
              onClearExistingContact={() => setReturningGuest(false)}
              readOnlyContact={rebookContactReadOnly}
              collectClientAddress={selectedService.locationType === 'client_address'}
              phoneDefaultCountry={phoneDefaultCountry}
              bookingVenueId={isCollective ? bookedAtVenueId : (ownerVenueId ?? bookedAtVenueId)}
              value={guest}
            />
          }
          belowSummary={
            <ConfirmExtras
              walkInLine={walkInLine}
              onSomeoneElse={
                walkInLine && walkIn.othersAsked()
                  ? () => {
                      setWalkInFrom('confirm');
                      walkIn.askWho();
                      goToStep('start_now');
                    }
                  : undefined
              }
              overrideWarnings={overriding ? (overrideWarnings ?? []) : null}
              overridePerson={visitServiceIds.length === 1 ? selectedSlot?.practitioner_name : null}
              overrideService={visitServiceIds.length === 1 ? selectedService?.serviceName : null}
              isWalkIn={source === 'walk-in'}
              followOn={staffFirstGroups.length === 0 ? followOnOfferFor(visitPicks(), 'confirm') : null}
              onAddService={
                staffFirstGroups.length === 0 && visitServiceIds.length === 1 ? changeServices : undefined
              }
            />
          }
        />
      ) : null}

    </View>
  );
}

const styles = StyleSheet.create({
  /**
   * No bottom padding. Each step either pins its "Continue" at the foot of this
   * column or ends its own scroll content with it, and `Screen` already reserves
   * the page padding plus the home-indicator strip beneath. Padding here only
   * added a third band of dead space and shortened every step's viewport.
   */
  container: {
    flex: 1,
    gap: spacing.sm,
  },
  groupButton: {
    marginTop: spacing.sm,
  },
});
