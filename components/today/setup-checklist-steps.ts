import type { Href } from 'expo-router';

import type { SetupStatus } from '@/lib/queries/useSetupStatus';

/**
 * Onboarding-aware setup-step derivation, ported from the web
 * `dashboard/SetupChecklist.tsx` (`getSteps` / `getSecondaryCatalogSteps`).
 *
 * The web is model-aware: the availability/booking-page steps relabel by primary
 * `booking_model`, per-model catalog steps are appended for each enabled add-on
 * model, and copy/labels switch on `onboarding_completed`. The hrefs are remapped
 * onto the app's in-app manage routes.
 *
 * Kept as a pure function (no React) so it can be unit-tested directly.
 */

/** The boolean SetupStatus fields that gate a step's completion. */
export type SetupStepKey =
  | 'profile_complete'
  | 'availability_set'
  | 'guest_booking_ready'
  | 'booking_link_shared'
  | 'stripe_connected'
  | 'first_booking_made'
  | 'secondary_event_catalog_ready'
  | 'secondary_class_catalog_ready'
  | 'secondary_resource_catalog_ready';

/** Ids of the post-onboarding prompts; these are NOT `SetupStatus` fields. */
export type SetupPromptKey =
  | 'customise_booking_page'
  | 'review_comms'
  | 'import_bookings_customers'
  | 'work_together';

/**
 * Steps a venue may legitimately never do, so they offer "Not now" (web parity:
 * `lib/venue/setup-checklist-steps.ts`). A snoozed row is hidden and stops
 * blocking the card from hiding itself, so only steps that are genuinely
 * optional belong here — the snooze API rejects any other key.
 */
export const OPTIONAL_SETUP_STEP_KEYS = [
  'stripe_connected',
  'first_booking_made',
  'import_bookings_customers',
  'work_together',
] as const;

export type OptionalSetupStepKey = (typeof OPTIONAL_SETUP_STEP_KEYS)[number];

export function isOptionalSetupStepKey(value: unknown): value is OptionalSetupStepKey {
  return (
    typeof value === 'string' && (OPTIONAL_SETUP_STEP_KEYS as readonly string[]).includes(value)
  );
}

/**
 * The three suggestion rows after onboarding, which tick once tapped through. The server keeps
 * those taps (`setup_checklist_clicked_keys`, `POST /api/venue/setup-checklist-clicked`, web FR-15)
 * and accepts no other key.
 */
export const SUGGESTION_SETUP_STEP_KEYS = [
  'customise_booking_page',
  'review_comms',
  'import_bookings_customers',
] as const;

export function isSuggestionSetupStepKey(value: unknown): value is SetupPromptKey {
  return (
    typeof value === 'string' && (SUGGESTION_SETUP_STEP_KEYS as readonly string[]).includes(value)
  );
}

export interface SetupStep {
  /**
   * Unique id + list key. For required steps this matches a `SetupStatus` field
   * and completion is read from that flag. The post-onboarding prompts use ids
   * that are not status fields; they complete once the user taps through to the
   * linked page (`completeOnClick`), tracked per device.
   */
  key: SetupStepKey | SetupPromptKey;
  label: string;
  description: string;
  /** The words on the step's button when it is pinned as the next step (web `actionLabel`). */
  actionLabel: string;
  /** In-app route. Omitted for web-only steps, which carry {@link webPath}. */
  route?: Href;
  /**
   * Web path opened in the browser instead of an in-app route: the public
   * booking page for "First test booking" (FR-11).
   */
  webPath?: string;
  /** Marks the step complete once its row is tapped (kept on the server, web FR-15). */
  completeOnClick?: boolean;
  /** A suggestion that ticks from its own status flag rather than a tap. */
  suggestion?: boolean;
  /** The row opens the share sheet (Copy link, Share, QR code) rather than a screen (web FR-7). */
  share?: boolean;
  /**
   * Offers "Not now". Snoozing counts as settled, so the row drops out of the
   * list and stops holding the whole card open. Keys must be in
   * {@link OPTIONAL_SETUP_STEP_KEYS} for the snooze API to accept them.
   */
  optional?: boolean;
}

/**
 * Extra prompts shown alongside the required steps once onboarding is complete
 * (web parity: `POST_ONBOARDING_SETUP_STEPS`). They are optional nudges, so they
 * complete on tap-through rather than from any server flag.
 */
export const POST_ONBOARDING_SETUP_STEPS: SetupStep[] = [
  {
    key: 'customise_booking_page',
    label: 'Customise your booking page',
    description:
      'Add your branding, cover photo, and welcome text so your booking page reflects your business.',
    route: '/manage/booking-page',
    actionLabel: 'Booking page',
    completeOnClick: true,
  },
  {
    key: 'review_comms',
    label: 'Review communications settings',
    description:
      'Check the emails and texts clients receive when they book, and tailor the wording to your business.',
    route: '/manage/communications',
    actionLabel: 'Communications',
    completeOnClick: true,
  },
  {
    key: 'import_bookings_customers',
    label: 'Import your clients and appointments',
    description:
      'Moving from another booking system? Bring your clients and appointments in, and set your services up from them.',
    // The in-app import wizard (same target as the More tab's "Import").
    route: '/import' as Href,
    actionLabel: 'Import data',
    // Opening the import is not importing: this one ticks once an import has finished (web U20).
    suggestion: true,
    optional: true,
  },
];

/**
 * People who rent a chair or a room beside this business (web `WORK_TOGETHER_STEP`; UX audit CO-6).
 * Offered only when the server says it works with nobody on ResNeo yet; it goes once the business is
 * linked, or with "Not now".
 */
const WORK_TOGETHER_STEP: SetupStep = {
  key: 'work_together',
  label: 'Do other self-employed people work here too?',
  description:
    'Share one booking page with them, or just see each other’s diaries. Everyone keeps their own clients and payments.',
  route: '/work-together' as Href,
  actionLabel: 'See how it works',
  suggestion: true,
  optional: true,
};

/** Normalise the loosely-typed `enabled_models` field into a string list. */
export function readEnabledModels(status: Pick<SetupStatus, 'enabled_models'>): string[] {
  const raw = status.enabled_models;
  if (!Array.isArray(raw)) return [];
  return raw.filter((m): m is string => typeof m === 'string');
}

function isUnifiedScheduling(model: string | undefined): boolean {
  return model === 'practitioner_appointment' || model === 'unified_scheduling';
}

function getAvailabilityStep(model: string | undefined, onboardingDone: boolean): SetupStep {
  switch (model) {
    case 'practitioner_appointment':
    case 'unified_scheduling':
      return {
        key: 'availability_set',
        label: onboardingDone ? 'Services & calendars' : 'Team & services',
        description: onboardingDone
          ? 'Adjust which services are offered on each calendar, or add more services.'
          : 'Add team calendars, link services, and set when clients can book.',
        route: '/manage/services',
        actionLabel: 'Open Services',
      };
    case 'event_ticket':
      return {
        key: 'availability_set',
        label: 'Events',
        description: 'Review your events and ticket types, or create new ones.',
        route: '/events',
        actionLabel: 'View events',
      };
    case 'class_session':
      return {
        key: 'availability_set',
        label: 'Classes & timetable',
        description: 'Review your class schedule, or add new classes.',
        route: '/classes',
        actionLabel: 'View timetable',
      };
    case 'resource_booking':
      return {
        key: 'availability_set',
        label: 'Resources',
        description: 'Review your bookable resources, or add new ones.',
        route: '/resources',
        actionLabel: 'View resources',
      };
    default:
      return {
        key: 'availability_set',
        label: 'Services & availability',
        description: 'Add staff calendars and set when clients can book.',
        route: '/manage/hours',
        actionLabel: 'Business hours',
      };
  }
}

/**
 * The row that makes a business bookable (web FR-6b): "Add your services". While it is open it is
 * the pinned next step, and it opens the AI services set-up (`?setup=ai`), as the web does.
 */
function getGuestBookingStep(model: string | undefined): SetupStep {
  if (isUnifiedScheduling(model)) {
    return {
      key: 'guest_booking_ready',
      label: 'Add your services',
      description: 'Your booking page is empty until you add a service. Moving from another system? The data import sets them up from your files.',
      route: '/manage/services?setup=ai' as Href,
      actionLabel: 'Add your services',
    };
  }
  return {
    key: 'guest_booking_ready',
    label: 'Public booking page',
    description:
      'Add at least one active service and complete availability so online clients can see times and book.',
    route: '/manage/booking-page',
    actionLabel: 'Booking page',
  };
}

function getSecondaryCatalogSteps(enabledModels: string[], onboardingDone: boolean): SetupStep[] {
  const steps: SetupStep[] = [];
  if (enabledModels.includes('event_ticket')) {
    steps.push({
      key: 'secondary_event_catalog_ready',
      label: 'Events',
      description: onboardingDone
        ? 'Optional: add another ticketed event or edit existing ones.'
        : 'Add a ticketed event so clients can book from your Events tab.',
      route: '/events',
      actionLabel: 'View events',
    });
  }
  if (enabledModels.includes('class_session')) {
    steps.push({
      key: 'secondary_class_catalog_ready',
      label: 'Classes',
      description: onboardingDone
        ? 'Optional: add a timetable rule or more class types.'
        : 'Add a class type and schedule so clients can book classes.',
      route: '/classes',
      actionLabel: 'View timetable',
    });
  }
  if (enabledModels.includes('resource_booking')) {
    steps.push({
      key: 'secondary_resource_catalog_ready',
      label: 'Resources',
      description: onboardingDone
        ? 'Optional: add another bookable resource or edit slots.'
        : 'Add a bookable resource so clients can book it from the Resources tab.',
      route: '/resources',
      actionLabel: 'View resources',
    });
  }
  return steps;
}

/**
 * "First test booking" opens your own public booking page, to book as a client
 * would (web parity, FR-11, review 2 Dec 2026). It opened the staff booking
 * form, which never shows what clients see. The server sends `venue_slug` from
 * the same release; before that, or with no booking page address yet, it opens
 * the Booking page screen, which links to the page.
 */
export function firstTestBookingStep(status: SetupStatus): SetupStep {
  const raw: unknown = status.venue_slug;
  const slug = typeof raw === 'string' ? raw.trim() : '';
  const base = {
    key: 'first_booking_made' as const,
    label: 'First test booking',
    description: 'Book yourself an appointment on your booking page to see what clients see.',
    optional: true,
  };
  return slug
    ? { ...base, webPath: `/book/${encodeURIComponent(slug)}`, actionLabel: 'Open booking page' }
    : { ...base, route: '/manage/booking-page', actionLabel: 'Booking page' };
}

/** The booking page's slug, when the server sends one. */
export function readVenueSlug(status: Pick<SetupStatus, 'venue_slug'>): string | null {
  const raw: unknown = status.venue_slug;
  const slug = typeof raw === 'string' ? raw.trim() : '';
  return slug || null;
}

/**
 * "Share your booking link" (web FR-7): opens the share sheet. It ticks once the link has been
 * copied or shared from anywhere in ResNeo, or a client has booked online. Only offered when the
 * server sends `booking_link_shared` (a web from 2 Dec 2026): an older one would leave it unticked
 * for good. With no booking page address yet it opens the Booking page screen, where it is set.
 */
export function shareLinkStep(status: SetupStatus): SetupStep | null {
  if (typeof status.booking_link_shared !== 'boolean') return null;
  const base = {
    key: 'booking_link_shared' as const,
    label: 'Share your booking link',
    description: 'Put it in your social media bio, on your website, or print the QR code.',
  };
  return readVenueSlug(status)
    ? { ...base, share: true, actionLabel: 'Share your link' }
    : { ...base, route: '/manage/booking-page', actionLabel: 'Booking page' };
}

/**
 * A member of a live collective has its own page resting: clients book on the shared page, which the
 * host designs. "Customise your booking page" asked it to style a page nobody sees, so the row asks it
 * to check how it appears on the shared one instead (web parity, 13 Dec 2026). Same key, so a click
 * already made still counts.
 */
export function forCollectiveMember(
  step: SetupStep,
  collective: { name: string; host_name: string } | null,
): SetupStep {
  if (!collective || step.key !== 'customise_booking_page') return step;
  return {
    ...step,
    label: 'Check how you appear on the shared booking page',
    description: `Clients book with you on the ${collective.name} page, which ${collective.host_name} designs. Check your details and the people shown for your business.`,
  };
}

/**
 * Build the ordered step list for a venue, mirroring the web `getSteps`.
 * Order: profile → availability (model-aware) → [booking page for table/USE] →
 * secondary catalog steps (per enabled add-on model) → Stripe → first booking.
 */
export function getSetupSteps(status: SetupStatus): SetupStep[] {
  const model = status.booking_model;
  const onboardingDone = status.onboarding_completed;
  const enabledModels = readEnabledModels(status);

  const steps: SetupStep[] = [
    {
      key: 'profile_complete',
      label: 'Business profile',
      description: onboardingDone
        ? 'Make sure your business name and address are filled in. This ticks once both are saved.'
        : 'Add your business name, address, phone number, and cover photo.',
      route: '/manage/venue-profile',
      actionLabel: onboardingDone ? 'Business profile' : 'Complete profile',
    },
    getAvailabilityStep(model, onboardingDone),
  ];

  if (model === 'table_reservation' || isUnifiedScheduling(model)) {
    steps.push(getGuestBookingStep(model));
  }

  steps.push(...getSecondaryCatalogSteps(enabledModels, onboardingDone));

  const share = shareLinkStep(status);
  if (share) steps.push(share);

  steps.push(
    {
      key: 'stripe_connected',
      label: 'Stripe payments',
      description: 'Connect Stripe so you can take deposits and card payments.',
      route: '/manage/payments' as Href,
      actionLabel: 'Connect Stripe',
      optional: true,
    },
    firstTestBookingStep(status),
  );

  // Post-onboarding "What's next" prompts, shown alongside the required steps.
  if (onboardingDone) {
    // Said only when the server says so: an older reply without the field shows no row.
    if (status.work_together === false) steps.push(WORK_TOGETHER_STEP);
    steps.push(...POST_ONBOARDING_SETUP_STEPS.map((step) => forCollectiveMember(step, status.collective_page ?? null)));
  }

  return steps;
}

/** Whether the boolean field for a step is satisfied on the status payload. */
export function isStepDone(status: SetupStatus, key: SetupStepKey): boolean {
  return status[key] === true;
}

/**
 * A required step is complete when its key maps to a truthy `SetupStatus` flag.
 * A `completeOnClick` prompt is complete once the user has tapped through to it
 * (its key is in `clickedStepKeys`). An optional step also counts as done once it
 * has been snoozed, so it drops out of the list and the progress count. Mirrors
 * the web `isStepComplete`.
 */
export function isStepComplete(
  status: SetupStatus,
  step: SetupStep,
  clickedStepKeys?: ReadonlySet<string>,
  snoozedStepKeys?: ReadonlySet<string>,
): boolean {
  // Added after this business finished or put away its checklist, so it does not bring the card back.
  if (step.key === 'work_together' && status.later_rows_settled === true) return true;
  if (step.optional && (snoozedStepKeys?.has(step.key) || clickedStepKeys?.has(step.key))) return true;
  if (step.completeOnClick) return Boolean(clickedStepKeys?.has(step.key));
  return isStepDone(status, step.key as SetupStepKey);
}

/**
 * The snoozed keys carried on the status payload, filtered to the ones that are
 * actually snoozeable. Older deploys omit the field entirely, which reads as
 * "nothing snoozed" rather than an error.
 */
export function readSnoozedStepKeys(
  status: Pick<SetupStatus, 'setup_checklist_snoozed_keys'>,
): ReadonlySet<string> {
  const raw = status.setup_checklist_snoozed_keys;
  if (!Array.isArray(raw)) return new Set();
  return new Set(raw.filter(isOptionalSetupStepKey));
}

export type SetupStepKind = 'required' | 'optional' | 'suggestion';

/**
 * Required rows are what a business needs before clients can find and book it, and only they
 * count in the progress figure. Optional rows (payments, a test booking) may never be done, and
 * suggestions (after onboarding) tick once tapped through. Web `stepKind`.
 */
export function stepKind(step: SetupStep): SetupStepKind {
  if (step.completeOnClick || step.suggestion) return 'suggestion';
  if (step.optional) return 'optional';
  return 'required';
}

/** Payments come early only for a business whose services ask for a deposit, full payment or a card. */
function paymentsComeEarly(status: SetupStatus): boolean {
  return status.takes_online_payments === true;
}

/**
 * Impact order (web FR-6b): what makes the business bookable first, then payments when its
 * services take them, then sharing the link, then a first test booking; payments for a business
 * that takes none come after that, and the suggestions last.
 */
function impactRank(step: SetupStep, status: SetupStatus): number {
  switch (step.key) {
    case 'guest_booking_ready':
      return 0;
    case 'availability_set':
      return 1;
    case 'profile_complete':
      return 2;
    case 'secondary_event_catalog_ready':
    case 'secondary_class_catalog_ready':
    case 'secondary_resource_catalog_ready':
      return 3;
    case 'stripe_connected':
      return paymentsComeEarly(status) ? 4 : 7;
    case 'booking_link_shared':
      return 5;
    case 'first_booking_made':
      return 6;
    default:
      return 8;
  }
}

/** The rows in impact order. The sort is stable, so the suggestions keep their own order. */
export function orderStepsByImpact(steps: readonly SetupStep[], status: SetupStatus): SetupStep[] {
  return [...steps].sort((a, b) => impactRank(a, status) - impactRank(b, status));
}

/**
 * The one row pinned as "Next step": the most important unfinished row. Never a suggestion, and
 * never payments for a business whose services take no payment. Null when only those are left.
 */
export function pickNextStep(
  orderedIncomplete: readonly SetupStep[],
  status: SetupStatus,
): SetupStep | null {
  return (
    orderedIncomplete.find(
      (step) =>
        stepKind(step) !== 'suggestion' &&
        !(step.key === 'stripe_connected' && !paymentsComeEarly(status)),
    ) ?? null
  );
}

export interface SetupProgress {
  /** Every row, in impact order. */
  steps: SetupStep[];
  /** The rows still to do, in impact order. */
  incompleteSteps: SetupStep[];
  /** The row pinned above the rest, or null. */
  nextStep: SetupStep | null;
  /** The unfinished rows other than the pinned one. */
  listedSteps: SetupStep[];
  /** Required rows done, and how many there are: only these count (web parity). */
  completedCount: number;
  totalCount: number;
  progressPct: number;
  /** Every required row is done; what is left is optional. */
  essentialsDone: boolean;
  /** True once every derived step is complete or snoozed (card should hide). */
  allComplete: boolean;
}

/**
 * Derive steps + completion counts in one pass (mirrors the web card's memo).
 * `clickedStepKeys` carries the tapped-through post-onboarding prompts; omit it
 * and those prompts simply read as incomplete. `snoozedStepKeys` defaults to
 * whatever the status payload carries, so callers only pass it to override.
 */
export function deriveSetupProgress(
  status: SetupStatus,
  clickedStepKeys?: ReadonlySet<string>,
  snoozedStepKeys: ReadonlySet<string> = readSnoozedStepKeys(status),
): SetupProgress {
  const steps = orderStepsByImpact(getSetupSteps(status), status);
  const isDone = (s: SetupStep) => isStepComplete(status, s, clickedStepKeys, snoozedStepKeys);
  const incompleteSteps = steps.filter((s) => !isDone(s));
  const required = steps.filter((s) => stepKind(s) === 'required');
  const completedCount = required.filter(isDone).length;
  const totalCount = required.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 100;
  const nextStep = pickNextStep(incompleteSteps, status);
  return {
    steps,
    incompleteSteps,
    nextStep,
    listedSteps: incompleteSteps.filter((s) => s !== nextStep),
    completedCount,
    totalCount,
    progressPct,
    essentialsDone: completedCount === totalCount,
    allComplete: steps.length > 0 && incompleteSteps.length === 0,
  };
}
