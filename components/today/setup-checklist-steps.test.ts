/**
 * Setup-step derivation (Domain 17) — pure `getSteps` / `deriveSetupProgress`
 * port of the web `dashboard/SetupChecklist`. Covers which steps appear for
 * which primary model + enabled add-on models, onboarding-aware labels, and the
 * completion/progress maths.
 */
import {
  OPTIONAL_SETUP_STEP_KEYS,
  deriveSetupProgress,
  getSetupSteps,
  isOptionalSetupStepKey,
  isSuggestionSetupStepKey,
  orderStepsByImpact,
  pickNextStep,
  readEnabledModels,
  readSnoozedStepKeys,
  stepKind,
} from '@/components/today/setup-checklist-steps';
import type { SetupStatus } from '@/lib/queries/useSetupStatus';

function status(partial: Partial<SetupStatus> = {}): SetupStatus {
  return {
    setup_checklist_dismissed: false,
    onboarding_completed: false,
    profile_complete: false,
    availability_set: false,
    guest_booking_ready: false,
    stripe_connected: false,
    first_booking_made: false,
    is_admin: true,
    booking_model: 'unified_scheduling',
    enabled_models: [],
    secondary_event_catalog_ready: true,
    secondary_class_catalog_ready: true,
    secondary_resource_catalog_ready: true,
    ...partial,
  };
}

function keys(s: SetupStatus): string[] {
  return getSetupSteps(s).map((step) => step.key);
}

describe('readEnabledModels', () => {
  it('returns string entries and ignores non-arrays / non-strings', () => {
    expect(readEnabledModels(status({ enabled_models: ['event_ticket', 1, null] }))).toEqual([
      'event_ticket',
    ]);
    expect(readEnabledModels(status({ enabled_models: undefined }))).toEqual([]);
    expect(readEnabledModels(status({ enabled_models: 'nope' as unknown as string[] }))).toEqual([]);
  });
});

describe('getSetupSteps — model-aware step set', () => {
  it('USE venue: profile → availability → booking page → stripe → first booking', () => {
    expect(keys(status({ booking_model: 'unified_scheduling' }))).toEqual([
      'profile_complete',
      'availability_set',
      'guest_booking_ready',
      'stripe_connected',
      'first_booking_made',
    ]);
  });

  it('table_reservation venue includes the booking-page step', () => {
    expect(keys(status({ booking_model: 'table_reservation' }))).toContain('guest_booking_ready');
  });

  it('event-only venue omits the booking-page step', () => {
    const k = keys(status({ booking_model: 'event_ticket' }));
    expect(k).not.toContain('guest_booking_ready');
    expect(k).toEqual([
      'profile_complete',
      'availability_set',
      'stripe_connected',
      'first_booking_made',
    ]);
  });

  it('appends a secondary catalog step per enabled add-on model, in order', () => {
    const k = keys(
      status({
        booking_model: 'unified_scheduling',
        enabled_models: ['event_ticket', 'class_session', 'resource_booking'],
      }),
    );
    expect(k).toEqual([
      'profile_complete',
      'availability_set',
      'guest_booking_ready',
      'secondary_event_catalog_ready',
      'secondary_class_catalog_ready',
      'secondary_resource_catalog_ready',
      'stripe_connected',
      'first_booking_made',
    ]);
  });

  it('only adds the enabled add-on models', () => {
    const k = keys(status({ enabled_models: ['class_session'] }));
    expect(k).toContain('secondary_class_catalog_ready');
    expect(k).not.toContain('secondary_event_catalog_ready');
    expect(k).not.toContain('secondary_resource_catalog_ready');
  });

  it('relabels the availability step on onboarding completion', () => {
    const pre = getSetupSteps(status({ booking_model: 'unified_scheduling', onboarding_completed: false }));
    const post = getSetupSteps(status({ booking_model: 'unified_scheduling', onboarding_completed: true }));
    const availPre = pre.find((s) => s.key === 'availability_set');
    const availPost = post.find((s) => s.key === 'availability_set');
    expect(availPre?.label).toBe('Team & services');
    expect(availPost?.label).toBe('Services & calendars');
  });

  it('maps add-on catalog steps to the in-app routes', () => {
    const steps = getSetupSteps(
      status({ enabled_models: ['event_ticket', 'class_session', 'resource_booking'] }),
    );
    const route = (key: string) => steps.find((s) => s.key === key)?.route;
    expect(route('secondary_event_catalog_ready')).toBe('/events');
    expect(route('secondary_class_catalog_ready')).toBe('/classes');
    expect(route('secondary_resource_catalog_ready')).toBe('/resources');
  });
});

describe('deriveSetupProgress — completion + progress', () => {
  it('counts only the required steps and computes a rounded percentage (web FR-6b)', () => {
    // USE venue with no add-ons: 3 required rows (profile, calendars, services); 2 done = 67%.
    const p = deriveSetupProgress(
      status({ booking_model: 'unified_scheduling', profile_complete: true, availability_set: true }),
    );
    expect(p.totalCount).toBe(3);
    expect(p.completedCount).toBe(2);
    expect(p.progressPct).toBe(67);
    // Impact order: services first; payments last for a business that takes none.
    expect(p.incompleteSteps.map((s) => s.key)).toEqual([
      'guest_booking_ready',
      'first_booking_made',
      'stripe_connected',
    ]);
    expect(p.allComplete).toBe(false);
  });

  it('flags allComplete only when every derived step is done', () => {
    const done = status({
      booking_model: 'unified_scheduling',
      profile_complete: true,
      availability_set: true,
      guest_booking_ready: true,
      stripe_connected: true,
      first_booking_made: true,
    });
    expect(deriveSetupProgress(done).allComplete).toBe(true);
    expect(deriveSetupProgress(done).progressPct).toBe(100);
  });

  it('an enabled add-on whose catalog is NOT ready keeps the card incomplete', () => {
    // All base steps done, but resources enabled + catalog not ready → still incomplete.
    const s = status({
      booking_model: 'unified_scheduling',
      enabled_models: ['resource_booking'],
      profile_complete: true,
      availability_set: true,
      guest_booking_ready: true,
      stripe_connected: true,
      first_booking_made: true,
      secondary_resource_catalog_ready: false,
    });
    const p = deriveSetupProgress(s);
    expect(p.allComplete).toBe(false);
    expect(p.incompleteSteps.map((step) => step.key)).toEqual(['secondary_resource_catalog_ready']);
  });
});

describe('snoozing optional steps', () => {
  /** Everything except the two optional steps is done. */
  const nearlyDone = status({
    booking_model: 'unified_scheduling',
    profile_complete: true,
    availability_set: true,
    guest_booking_ready: true,
  });

  it('marks exactly the steps a business may never do as optional', () => {
    expect(OPTIONAL_SETUP_STEP_KEYS).toEqual([
      'stripe_connected',
      'first_booking_made',
      'import_bookings_customers',
      'work_together',
    ]);
    const optional = getSetupSteps(nearlyDone)
      .filter((s) => s.optional)
      .map((s) => s.key);
    expect(optional).toEqual(['stripe_connected', 'first_booking_made']);
  });

  it('rejects keys the snooze API would not accept', () => {
    expect(isOptionalSetupStepKey('stripe_connected')).toBe(true);
    expect(isOptionalSetupStepKey('profile_complete')).toBe(false);
    expect(isOptionalSetupStepKey(undefined)).toBe(false);
  });

  it('drops a snoozed step from the list and counts it as done', () => {
    const p = deriveSetupProgress(
      { ...nearlyDone, setup_checklist_snoozed_keys: ['stripe_connected'] },
      undefined,
    );
    expect(p.incompleteSteps.map((s) => s.key)).toEqual(['first_booking_made']);
    // Optional rows never count in the figure, snoozed or not.
    expect(p.completedCount).toBe(3);
    expect(p.totalCount).toBe(3);
  });

  it('lets the card hide itself once the optional steps are snoozed', () => {
    // The whole point: a venue that never takes payments online is not nagged
    // forever by a checklist that can never reach 100%.
    const p = deriveSetupProgress({
      ...nearlyDone,
      setup_checklist_snoozed_keys: ['stripe_connected', 'first_booking_made'],
    });
    expect(p.allComplete).toBe(true);
    expect(p.progressPct).toBe(100);
  });

  it('never snoozes away a required step, even if the server sent its key', () => {
    const p = deriveSetupProgress({
      ...status({ booking_model: 'unified_scheduling' }),
      setup_checklist_snoozed_keys: ['profile_complete', 'availability_set'],
    });
    expect(p.incompleteSteps.map((s) => s.key)).toContain('profile_complete');
  });

  it('reads nothing snoozed when the field is absent (older deploys)', () => {
    expect(readSnoozedStepKeys(status()).size).toBe(0);
    expect(deriveSetupProgress(nearlyDone).incompleteSteps).toHaveLength(2);
  });

  it('keeps a snoozed step complete even after it is genuinely done', () => {
    // Belt and braces: snoozing then connecting Stripe must not resurrect the row.
    const p = deriveSetupProgress({
      ...nearlyDone,
      stripe_connected: true,
      setup_checklist_snoozed_keys: ['stripe_connected'],
    });
    expect(p.incompleteSteps.map((s) => s.key)).toEqual(['first_booking_made']);
  });
});

describe('First test booking (FR-11)', () => {
  function firstBooking(s: SetupStatus) {
    return getSetupSteps(s).find((step) => step.key === 'first_booking_made');
  }

  it('opens the public booking page, not the staff booking form', () => {
    const step = firstBooking({ ...status(), venue_slug: 'studio-one' } as SetupStatus);
    expect(step).toMatchObject({
      description: 'Book yourself an appointment on your booking page to see what clients see.',
      webPath: '/book/studio-one',
      optional: true,
    });
    expect(step?.route).toBeUndefined();
  });

  it('opens the Booking page screen while the server sends no booking page address', () => {
    const step = firstBooking(status());
    expect(step?.route).toBe('/manage/booking-page');
    expect(step?.webPath).toBeUndefined();
  });
});

describe('web parity, 2 Dec 2026 (FR-6b, FR-7)', () => {
  it('calls the bookable row "Add your services" and opens the AI services set-up', () => {
    const step = getSetupSteps(status()).find((x) => x.key === 'guest_booking_ready');
    expect(step).toMatchObject({
      label: 'Add your services',
      description: 'Your booking page is empty until you add a service. Moving from another system? The data import sets them up from your files.',
      route: '/manage/services?setup=ai',
      actionLabel: 'Add your services',
    });
  });

  it('adds "Share your booking link" only when the server sends booking_link_shared', () => {
    expect(keys(status())).not.toContain('booking_link_shared');
    const withShare = getSetupSteps(status({ booking_link_shared: false, venue_slug: 'studio-one' }));
    const share = withShare.find((x) => x.key === 'booking_link_shared');
    expect(share).toMatchObject({ label: 'Share your booking link', share: true, actionLabel: 'Share your link' });
    expect(stepKind(share!)).toBe('required');
  });

  it('opens the Booking page screen for sharing when there is no booking page address yet', () => {
    const share = getSetupSteps(status({ booking_link_shared: false })).find((x) => x.key === 'booking_link_shared');
    expect(share?.share).toBeUndefined();
    expect(share?.route).toBe('/manage/booking-page');
  });

  it('orders by impact and pins the most important unfinished row', () => {
    const s = status({ booking_link_shared: false, venue_slug: 'a' });
    const ordered = orderStepsByImpact(getSetupSteps(s), s).map((x) => x.key);
    expect(ordered).toEqual([
      'guest_booking_ready',
      'availability_set',
      'profile_complete',
      'booking_link_shared',
      'first_booking_made',
      'stripe_connected',
    ]);
    expect(deriveSetupProgress(s).nextStep?.key).toBe('guest_booking_ready');
  });

  it('brings payments forward when services take them, and never pins them otherwise', () => {
    const base = {
      profile_complete: true,
      availability_set: true,
      guest_booking_ready: true,
      booking_link_shared: false,
      venue_slug: 'a',
    };
    expect(deriveSetupProgress(status({ ...base, takes_online_payments: true })).nextStep?.key).toBe(
      'stripe_connected',
    );
    expect(deriveSetupProgress(status({ ...base, takes_online_payments: false })).nextStep?.key).toBe(
      'booking_link_shared',
    );
    const onlyStripe = status({ ...base, booking_link_shared: true, first_booking_made: true });
    expect(pickNextStep(deriveSetupProgress(onlyStripe).incompleteSteps, onlyStripe)).toBeNull();
  });

  it('never pins a suggestion', () => {
    const s = status({
      onboarding_completed: true,
      profile_complete: true,
      availability_set: true,
      guest_booking_ready: true,
      stripe_connected: true,
      first_booking_made: true,
    });
    const p = deriveSetupProgress(s);
    expect(p.incompleteSteps.map((x) => stepKind(x))).toEqual(['suggestion', 'suggestion', 'suggestion']);
    expect(p.nextStep).toBeNull();
    expect(p.essentialsDone).toBe(true);
  });

  it('knows the three suggestion keys the clicked route accepts', () => {
    expect(isSuggestionSetupStepKey('review_comms')).toBe(true);
    expect(isSuggestionSetupStepKey('stripe_connected')).toBe(false);
  });
});

describe('getSetupSteps for a member of a live collective (web parity, 13 Dec 2026)', () => {
  it('asks the member to check how it appears on the shared page, under the same key', () => {
    const steps = getSetupSteps(
      status({ onboarding_completed: true, collective_page: { name: 'Juniper Hair Studio', host_name: 'Juniper Hair Studio' } }),
    );
    const row = steps.find((s) => s.key === 'customise_booking_page')!;
    expect(row.label).toBe('Check how you appear on the shared booking page');
    expect(row.description).toContain('Juniper Hair Studio page');
  });

  it('leaves the row as it is for everyone else', () => {
    const row = getSetupSteps(status({ onboarding_completed: true })).find((s) => s.key === 'customise_booking_page')!;
    expect(row.label).toBe('Customise your booking page');
  });
});

describe('Work together (UX audit CO-6)', () => {
  const row = (partial: Partial<SetupStatus>) =>
    getSetupSteps(status({ onboarding_completed: true, ...partial })).find((s) => s.key === 'work_together');

  it('is offered only when the server says the business works with nobody on ResNeo yet', () => {
    expect(row({ work_together: false })?.route).toBe('/work-together');
    expect(row({ work_together: true })).toBeUndefined();
    // An older server does not say.
    expect(row({})).toBeUndefined();
    expect(row({ work_together: false, onboarding_completed: false })).toBeUndefined();
  });

  it('goes with "Not now", and does not bring back a checklist finished before it existed', () => {
    const open = status({ onboarding_completed: true, work_together: false });
    const left = (s: SetupStatus) => deriveSetupProgress(s).incompleteSteps.map((step) => step.key);
    expect(left(open)).toContain('work_together');
    expect(left({ ...open, setup_checklist_snoozed_keys: ['work_together'] })).not.toContain('work_together');
    expect(left({ ...open, later_rows_settled: true })).not.toContain('work_together');
    // A suggestion never counts towards the figure, nor is it pinned as the next step.
    expect(stepKind(row({ work_together: false })!)).toBe('suggestion');
  });
});
