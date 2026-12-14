// GENERATED from the web's src/lib/api/response-schemas.ts by `npm run copy:shared` in the web repo.
// Do not edit by hand: change the web file and run the script, which also updates response-schemas.sha256
// here, which response-schemas.sync.test.ts checks.
// ---- copied from the web below this line ----
/**
 * Response schemas: what the web's routes answer and the ResNeo app reads (codebase standards plan
 * P4.5). The app's API client is typed by hand (`data as T`), so a route that drops or renames a
 * field the app reads breaks a screen with nothing to say why. These schemas are the contract.
 *
 * - Each schema describes what its route returns TODAY, success and refusal both.
 * - Objects are passthrough: the web may add fields without breaking older app builds.
 * - A field is required only when the app reads it with no fallback. Everything else is optional,
 *   so a schema never fails on a field the app does not depend on.
 *
 * The web's route tests parse every response against these (`response-schemas.create.test.ts`,
 * `response-schemas.app-routes.test.ts`). The app's `apiFetch` checks them in development and
 * tests, never in production.
 *
 * This file is COPIED to the app (`lib/api/response-schemas.ts`) by
 * `scripts/sync-response-schemas.mjs`, with its hash beside each copy. So it imports nothing but
 * zod, and every edit here is followed by running that script.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------------------------

/** An object that keeps fields the schema does not name: the web may add, never take away. */
function obj<T extends z.ZodRawShape>(shape: T) {
  return z.object(shape).passthrough();
}

const str = z.string();
const strN = z.string().nullable();
const num = z.number();
const numN = z.number().nullable();
const bool = z.boolean();
/** Optional and nullable: a field the app reads with a fallback. */
const opt = <T extends z.ZodTypeAny>(t: T) => t.nullable().optional();

/**
 * A refusal. The app shows `error`, or `message` when a route answers `{ code, message }` with no
 * `error` (the no-show fee charge does), so one of the two must be a string
 * (`getApiErrorMessage` in the app's `lib/api/client.ts`).
 */
export const apiErrorSchema = z.union([
  obj({ error: str, code: str.optional() }),
  obj({ message: str, code: str.optional() }),
]);

// ---------------------------------------------------------------------------------------------
// Create routes
// ---------------------------------------------------------------------------------------------

const bookingStatus = z.enum(['Pending', 'Booked']);
const paymentMode = z.enum(['payment', 'setup', 'payment_with_setup', 'linked']);

const complianceWarning = obj({
  compliance_type_id: str,
  compliance_type_name: str,
  enforcement: str,
  state: str,
  severity: str.optional(),
});

/** Card on file (plan §10). The app reads it through `parseStaffCreateCardOnFile`, which tolerates any shape. */
const cardOnFile = obj({ state: str.optional(), covered: bool.optional() });

/** Optional fields every staff create may carry. */
const staffCreateExtras = {
  payment_url: str.optional(),
  payment_link_sent: bool.optional(),
  card_on_file: cardOnFile.optional(),
  card_hold_requested: bool.optional(),
  guest_id: str.optional(),
  compliance_warnings: z.array(complianceWarning).optional(),
  availability_override_warnings: z.array(str).optional(),
};

/** POST /api/booking/create: the public booking page (the app does not call it). */
export const bookingCreateSchema = obj({
  booking_id: str,
  status: bookingStatus,
  requires_deposit: bool,
  payment_mode: paymentMode,
  deposit_amount_pence: num.optional(),
  cancellation_notice_hours: num.optional(),
  client_secret: str.optional(),
  stripe_account_id: str.optional(),
  card_hold_fee_pence: opt(num),
  manage_booking_url: str.optional(),
  ...staffCreateExtras,
});

/** POST /api/booking/create-multi-service and create-group: the app's `GroupedBookingResponse`. */
export const groupedCreateSchema = obj({
  group_booking_id: str,
  booking_ids: z.array(str),
  primary_booking_id: str.optional(),
  requires_deposit: bool,
  total_deposit_pence: num,
  status: bookingStatus,
  client_secret: str.optional(),
  stripe_account_id: str.optional(),
  cancellation_notice_hours: num.optional(),
  payment_mode: paymentMode.optional(),
  card_hold_fee_pence: opt(num),
  linked_checkout: obj({ id: str, payment_url: strN }).optional(),
  linked_visit_id: str.optional(),
  /** Each business's part of a visit across businesses; the app does not read inside them yet. */
  parts: z.array(obj({})).optional(),
  ...staffCreateExtras,
});

/** POST /api/venue/bookings: the app's `CreateBookingResponse`. */
export const venueBookingCreateSchema = obj({
  booking_id: str,
  message: str.optional(),
  deposit_kept: bool.optional(),
  deposit_cancel_at: opt(str),
  ...staffCreateExtras,
});

const chargeKind = z.enum(['none', 'deposit', 'full_payment', 'card_hold']);

/**
 * POST /api/venue/bookings/quote (plan P4.2): what a staff booking would come to. The app reads a
 * quote only when `quote_version` is there, and its own rules otherwise.
 */
export const bookingQuoteSchema = obj({
  quote_version: num,
  mode: z.enum(['single', 'visit', 'group']),
  cancellation_notice_hours: num,
  card_payments_available: bool,
  items: z.array(
    obj({
      index: num,
      service_id: str,
      calendar_id: str,
      date: str,
      start: str,
      end: str,
      duration_minutes: num,
      buffer_minutes: num,
      processing_tail_minutes: num,
      estimated_end_time: strN,
      processing_blocks: z.array(obj({ start_minute: num, duration_minutes: num })),
      price: obj({ service_pence: numN, addons_pence: num, total_pence: num }),
      charge: obj({
        kind: chargeKind,
        amount_pence: num,
        card_hold_fee_pence: numN,
        offered_kind: chargeKind,
        offered_amount_pence: num,
        card_hold_percent: numN,
      }),
    }),
  ),
  totals: obj({
    price_pence: num,
    duration_minutes: num,
    starts_at: str,
    ends_at: str,
    charge_now_pence: num,
    offered_charge_pence: num,
    card_hold_fee_pence: num,
  }),
  deposit: obj({
    required: bool,
    amount_pence: num,
    offered_amount_pence: num,
    word: z.enum(['deposit', 'payment']),
    cancel_choice: bool,
    deadline_text: strN,
    cancel_label: strN,
    kept: bool.nullable(),
    cancel_at: strN,
    outcome_line: strN,
  }),
  card_hold: obj({
    required: bool,
    fee_pence: num,
    consent_text: strN,
    percent: numN,
    percent_label: strN,
  }),
});

// ---------------------------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------------------------

const timelineEvent = obj({ id: str, event_type: str, created_at: str });
const communication = obj({ id: str, message_type: str, channel: str, status: str, created_at: str });

/**
 * `money_display` (codebase health plan §2.2): the booking's money worked out once on the server.
 * The row block rides on list, calendar grid and day sheet rows; the full block on the booking GET
 * and its summary. Absent from older servers, so the block itself is optional; inside it every field
 * is sent. `text` may hold "{amount}", filled with `pence` in `currency`.
 */
const cardStateWord = z.enum(['protected', 'waiting', 'not_needed', 'charged']);
const moneyText = obj({ text: str, pence: numN });
const moneyDisplayRowShape = {
  v: z.literal(1),
  currency: z.enum(['GBP', 'EUR']),
  word: z.enum(['deposit', 'payment']).nullable(),
  paid_in_full: bool,
  owes_capture: bool,
  deposit_failed: bool,
  owes_nothing: bool,
  card_state: cardStateWord.nullable(),
  badge: obj({ text: str, pence: numN, tone: z.enum(['warning', 'success', 'info', 'neutral', 'danger']) }).nullable(),
};
const moneyDisplayRowSchema = obj(moneyDisplayRowShape);
const moneyDisplaySchema = obj({
  ...moneyDisplayRowShape,
  total_pence: numN,
  visit_total_pence: numN,
  paid_pence: num,
  online_paid_pence: numN,
  balance_due_pence: numN,
  header: moneyText,
  lines: z.array(
    obj({
      key: str,
      kind: z.enum(['service', 'addon', 'visit_line', 'booking_total', 'visit_total', 'paid_online', 'paid_so_far', 'outstanding']),
      label: str,
      pence: numN,
      note: strN,
      emphasis: bool,
      indent: bool,
    }),
  ),
});

/** GET /api/venue/bookings/[id]: the app's `BookingDetail`. */
export const bookingDetailSchema = obj({
  id: str,
  status: str,
  booking_date: str,
  booking_time: str,
  party_size: num,
  guest_id: strN,
  guest: obj({
    id: str,
    first_name: strN,
    last_name: strN,
    email: opt(str),
    phone: opt(str),
    visit_count: opt(num),
    last_visit_date: opt(str),
    /** Across a collective that shares the client (absent on older servers): "First visit here". */
    combined_visit_count: opt(num),
    combined_last_visit_date: opt(str),
  }).nullable(),
  booking_end_time: opt(str),
  estimated_end_time: opt(str),
  deposit_status: opt(str),
  deposit_amount_pence: opt(num),
  group_booking_id: opt(str),
  linked_visit_id: opt(str),
  practitioner_name: opt(str),
  inferred_booking_model: opt(str),
  table_assignments: z.array(obj({ id: str, name: str })).optional(),
  addons: z.array(obj({})).optional(),
  events: z.array(timelineEvent).optional(),
  communications: z.array(communication).optional(),
  card_hold: opt(obj({})),
  booking_total_price_pence: opt(num),
  amount_paid_pence: opt(num),
  balance_due_pence: opt(num),
  payment_state: opt(str),
  // Both null when any service of the visit has no price the server can work out (§5.7); the app
  // reads them as `number | null` (Sentry, 9 Dec 2026).
  visit_payment: opt(obj({ booking_ids: z.array(str), total_pence: numN, balance_due_pence: numN })),
  visit_pay_link: opt(obj({ checkout_id: str })),
  viewer_link: opt(obj({ venue_id: str, act: str, pii: bool })),
  payments: z.array(obj({})).optional(),
  can_delete: bool.optional(),
  /** P4.3: the owed-deposit line and "Keep without deposit", from the server (absent on older ones). */
  deposit_owed_line: opt(str),
  can_keep_without_deposit: bool.optional(),
  keep_without_deposit: opt(obj({ label: str, title: str, message: str, confirm_label: str })),
  /** R1125-F4: a cancel now asks "Who cancelled?" and sends `cancelled_by` (absent on older servers). */
  cancel_asks_who: bool.optional(),
  /** The question's body when `cancel_asks_who` (card, deposit or both; R1125-F4). */
  cancel_question_message: str.nullable().optional(),
  money_display: opt(moneyDisplaySchema),
});

/** One row of GET /api/venue/bookings/list: the app's `BookingListRow`. */
const bookingListRow = obj({
  id: str,
  booking_date: str,
  booking_time: strN,
  party_size: num,
  status: str,
  guest_name: str,
  deposit_status: strN,
  guest_id: opt(str),
  group_booking_id: opt(str),
  calendar_id: opt(str),
  practitioner_id: opt(str),
  booking_end_time: opt(str),
  estimated_end_time: opt(str),
  booking_addon_labels: z.array(str).optional(),
  visit_service_names: z.array(str).optional(),
  // A word, not an object: protected, waiting, not_needed or charged (BookingCardState); null otherwise.
  card_state: opt(cardStateWord),
  // "payment" when the money asked for is the whole price, else "deposit"; null with no deposit.
  // Kept for older app builds; `money_display.word` says the same.
  deposit_word: opt(z.enum(['payment', 'deposit'])),
  money_display: opt(moneyDisplayRowSchema),
});

/** A range longer than its `limit` says so (PERF-2): `truncated` with the rows it was allowed. */
export const bookingsListSchema = obj({
  bookings: z.array(bookingListRow),
  truncated: bool.optional(),
  max_rows: num.optional(),
});

/** GET /api/venue/calendar-grid: each calendar's days and bookings, each with its card state and money. */
export const calendarGridSchema = obj({
  calendars: z.array(
    obj({
      dates: z.array(
        obj({
          bookings: z.array(obj({ id: str, card_state: opt(cardStateWord), money_display: opt(moneyDisplayRowSchema) })),
        }),
      ),
    }),
  ),
});

/** POST /api/venue/bookings/[id]/charge: cash or external (`success`), or a card attempt (the intent). */
export const bookingChargeSchema = z.union([
  obj({ success: bool, amount_pence: num.optional(), balance_due_pence: opt(num), replayed: bool.optional() }),
  obj({ payment_intent_id: str, client_secret: strN, amount_pence: num }),
]);

const noShowLine = obj({
  booking_id: str,
  hold_id: str,
  booking_date: str,
  booking_time: str,
  fee_pence: num,
  chargeable: bool,
  refusal: strN,
});

/** GET /api/venue/visits/[groupBookingId]/charge-no-show. The app falls back to `[]` for both arrays. */
export const noShowChargesSchema = obj({
  groups: z.array(obj({ key: str, kind: str, total_pence: num, lines: z.array(noShowLine) })).optional(),
  unchargeable: z.array(noShowLine).optional(),
});

/**
 * POST /api/venue/visits/[groupBookingId]/charge-no-show. When every charge fails the route answers
 * 402 with this same body, which the app reads as an answer, so the refusal schema allows it too.
 */
export const noShowChargeResultSchema = obj({
  charges: z.array(obj({ key: str, kind: str })),
  skipped: z.array(obj({ booking_id: str, refusal: str, message: str })).optional(),
});

/**
 * The same POST with an `action` answers its own shape. Each names the one field the route always
 * sends for that action, so the union below cannot pass an answer that fits none of them. The app
 * reported the waive and payment-link answers as broken (Sentry, 7 Dec 2026) when only the charge
 * shape was listed.
 */
/** `{ action: 'release' }` (waive the fee). The app falls back to `[]`. */
export const noShowReleaseResultSchema = obj({ released_booking_ids: z.array(str) });
/** `{ action: 'refund' }`. */
export const noShowRefundResultSchema = obj({ refunded_pence: num });
/** `{ action: 'payment_link' }`. The app falls back for `message` and the link's `url`. */
export const noShowPayLinkResultSchema = obj({ payment_link: obj({ url: opt(str) }), message: opt(str) });

/** Every 200 answer of POST charge-no-show, whichever action was asked. */
export const noShowPostResultSchema = z.union([
  noShowChargeResultSchema,
  noShowReleaseResultSchema,
  noShowRefundResultSchema,
  noShowPayLinkResultSchema,
]);

// ---------------------------------------------------------------------------------------------
// Venue, services and calendars
// ---------------------------------------------------------------------------------------------

/** GET /api/venue: the app's `VenueBootstrap`. */
export const venueBootstrapSchema = obj({
  id: str,
  name: str,
  slug: str,
  timezone: str,
  currency: str,
  booking_model: str,
  active_booking_models: z.array(str),
  enabled_models: z.array(str),
  pricing_tier: strN,
  current_user_role: str,
  feature_flags: obj({ raw: obj({}).nullable().optional(), resolved: obj({}) }),
  logo_url: opt(str),
  terminology: opt(obj({})),
  current_user_permissions: opt(obj({})),
  opening_hours: opt(obj({})),
  booking_page_config: opt(obj({})),
  login_emails: z.array(str).optional(),
  dismissed_prompts: opt(z.array(str)),
  feature_offers: opt(obj({})),
  /** SVC-F1: the bill has paused changes (`venueBillingLockOf`); null when it has not. */
  billing_lock: opt(z.enum(['past_due', 'ended'])),
  /** The business has closed its public booking page (`venues.booking_page_closed`). Absent on older servers. */
  booking_page_closed: bool.optional(),
});

const categoryRef = obj({ id: str, name: str, sort_order: num });

/** GET /api/venue/appointment-services: the app's `ManagedServicesResponse`. */
export const appointmentServicesSchema = obj({
  services: z.array(
    obj({
      id: str,
      name: str,
      duration_minutes: num,
      price_pence: opt(num),
      is_active: bool.optional(),
      category_id: opt(str),
      variants: z.array(obj({ id: str, name: str })).optional(),
      // Each group answers as { group: { id, name, ... }, addons: [...] } (loadAddonGroupsForServices).
      addon_groups: z.array(obj({ group: obj({ id: str, name: str }), addons: z.array(obj({ id: str })).optional() })).optional(),
      processing_time_blocks: opt(z.array(obj({}))),
    }),
  ),
  practitioner_services: z.array(obj({ practitioner_id: str, service_id: str })).optional(),
  categories: z.array(categoryRef).optional(),
  collective_calendars: z.array(obj({})).optional(),
});

const hoursRange = obj({ start: str, end: str });

/** GET /api/venue/practitioners (and `?roster=1`, `?staff_assignable=1`): the app's `PractitionersResponse`. */
export const practitionersSchema = obj({
  practitioners: z.array(
    obj({
      id: str,
      name: str,
      sort_order: num,
      is_active: bool,
      colour: opt(str),
      calendar_type: opt(str),
      working_hours: opt(z.record(str, z.array(hoursRange))),
      break_times: z.array(hoursRange).optional(),
      days_off: opt(z.array(str)),
    }),
  ),
});

/** GET /api/venue/service-categories. */
export const serviceCategoriesSchema = obj({ categories: z.array(categoryRef) });

/** POST and PATCH /api/venue/service-categories: the heading written. */
export const serviceCategoryWriteSchema = obj({ category: categoryRef });

/** PATCH /api/venue/addon-groups/[id]: the app's `AddonGroupUpsertResponse`. */
export const addonGroupUpsertSchema = obj({
  group: obj({
    id: str,
    name: str,
    prompt_to_client: strN,
    description: strN,
    selection_type: z.enum(['single', 'multi']),
    min_select: num,
    max_select: numN,
    hidden_from_online: bool,
    is_active: bool,
    sort_order: num,
  }),
  addons: z.array(
    obj({
      id: str,
      addon_group_id: str,
      name: str,
      additional_price_pence: num,
      additional_duration_minutes: num,
      is_active: bool,
      sort_order: num,
    }),
  ),
});

/** DELETE /api/venue/addon-groups/[id]. */
export const addonGroupDeleteSchema = obj({ success: bool.optional(), archived: bool.optional() });

/** GET /api/venue/calendar-amended-hours?from&to. The app falls back to `[]`. */
export const amendedHoursSchema = obj({
  entries: z
    .array(
      obj({
        kind: z.enum(['hours', 'closed']),
        date_start: str,
        date_end: str,
        periods: z.array(obj({})),
        reason: strN,
        calendar_id: str,
        calendar_name: str,
      }),
    )
    .optional(),
});

/** GET /api/venue/practitioner-leave?from&to: the app's `PractitionerLeaveResponse`. */
export const practitionerLeaveSchema = obj({
  periods: z.array(
    obj({
      id: str,
      practitioner_id: str,
      start_date: str,
      end_date: str,
      leave_type: str,
      notes: strN,
      practitioner_name: str.optional(),
      unavailable_start_time: opt(str),
      unavailable_end_time: opt(str),
    }),
  ),
});

/** GET /api/venue/collectives/[id]/offerings?source_venue_id: a member's own services. The app falls back to `[]`. */
export const collectiveOfferingsSchema = obj({
  services: z.array(obj({ id: str, name: str, duration_minutes: numN, price_pence: numN })).optional(),
});

// ---------------------------------------------------------------------------------------------
// Classes, events and resources
// ---------------------------------------------------------------------------------------------

/** GET /api/venue/classes: the app's `ManagedClassesResponse`. */
export const classesSchema = obj({
  class_types: z.array(obj({ id: str, name: str, duration_minutes: num, capacity: num })),
  timetable: z.array(obj({ id: str, class_type_id: str, day_of_week: num, start_time: str, is_active: bool })),
  instances: z.array(obj({ id: str, class_type_id: str, instance_date: str, start_time: str, is_cancelled: bool })),
  unified_calendars: z.array(obj({ id: str, name: str })).optional(),
  practitioners: z.array(obj({ id: str, name: str })).optional(),
});

/** GET /api/venue/experience-events: the app's `ManagedEventsResponse`. */
export const experienceEventsSchema = obj({
  events: z.array(
    obj({
      id: str,
      name: str,
      description: strN,
      event_date: str,
      start_time: str,
      end_time: str,
      capacity: num,
      image_url: strN,
      calendar_id: strN,
      payment_requirement: str,
      deposit_amount_pence: numN,
      ticket_types: z.array(obj({ name: str, price_pence: num })),
    }),
  ),
});

/** GET /api/venue/resources: the app's `ResourcesManageResponse`. */
export const resourcesSchema = obj({
  resources: z.array(
    obj({
      id: str,
      name: str,
      resource_type: strN,
      display_on_calendar_id: strN,
      slot_interval_minutes: num,
      min_booking_minutes: num,
      max_booking_minutes: num,
      price_per_slot_pence: numN,
      payment_requirement: str,
      deposit_amount_pence: numN,
      is_active: bool,
      availability_hours: obj({}).nullable(),
      sort_order: num,
    }),
  ),
});

// ---------------------------------------------------------------------------------------------
// Compliance, reports, profile and notifications
// ---------------------------------------------------------------------------------------------

/** GET /api/venue/compliance/requirements (every filter): the app's `ComplianceRequirementRow[]`. */
export const complianceRequirementsSchema = obj({
  requirements: z.array(
    obj({
      id: str,
      compliance_type_id: str,
      enforcement: str,
      lock_period_hours: numN,
      online_collection: str,
      appointment_service_id: strN,
      service_item_id: strN,
      compliance_type_name: str,
      compliance_type_category: str,
      compliance_type_is_active: bool,
      scope: str.optional(),
      compliance_type_client_form_can_meet: bool.optional(),
    }),
  ),
});

/** GET /api/venue/compliance/types/[id]: the app's `ComplianceTypeWithVersion` and `ComplianceTemplateDetail`. */
export const complianceTypeSchema = obj({
  type: obj({
    id: str,
    name: str,
    category: str,
    result_type: str,
    validity_period_days: numN,
    is_active: bool,
  }),
  version: obj({ id: str, version_number: num, form_schema: obj({}).nullable() }).nullable(),
  result_type_locked: bool.optional(),
});

const payout = obj({
  id: str,
  amount_pence: num,
  currency: str,
  arrival_date: str,
  created_at: str,
  status: str,
  automatic: bool,
  fees_pence: numN,
  payments_pence: numN,
  refunds_pence: numN,
  other_pence: numN,
  items_count: numN,
});

/** GET /api/venue/reports/payouts: the list (`PosPayoutsReport`) or, with `?payout=`, one payout (`PosPayoutDetail`). */
export const payoutsSchema = z.union([
  obj({ from: str, to: str, currency: str, connected: bool, payouts: z.array(payout), truncated: bool }),
  obj({ currency: str, payout, items: z.array(obj({})) }),
]);

/** GET /api/venue/reports/sms-usage: each text sent in a range and its segments (sms-usage-report.ts). */
const smsUsageMessage = obj({
  id: str,
  local_date: str,
  local_time: str,
  type_key: str,
  type_label: str,
  segments: num,
  client_name: strN,
  client_erased: bool,
  recipient_phone: strN,
  body: strN,
  characters: numN,
  special_characters: z.boolean().nullable(),
});

export const smsUsageReportSchema = obj({
  from: str,
  to: str,
  today: str,
  billing_period: bool,
  allowance: obj({ included: num, counted: num, over: num, over_pence: num }).nullable(),
  totals: obj({ texts: num, segments: num, long_texts: num, average_segments: num }),
  by_type: z.array(obj({ key: str, label: str, texts: num, segments: num })),
  grain: z.enum(['day', 'week', 'month']),
  periods: z.array(obj({ period_start: str, period_end: str, texts: num, segments: num })),
  messages: obj({
    rows: z.array(smsUsageMessage),
    total: num,
    segments: num,
    page: num,
    page_size: num,
    pages: num,
    truncated: bool,
  }),
});

/** GET and PATCH /api/v1/me/profile: the customer's profile, null before one is saved. */
export const meProfileSchema = obj({
  profile: obj({
    display_name: opt(str),
    first_name: opt(str),
    last_name: opt(str),
    phone: opt(str),
    notification_preferences: opt(obj({})),
  }).nullable(),
  user: obj({ id: str.optional(), email: opt(str) }).nullable().optional(),
});

/** GET and PATCH /api/venue/notifications/preferences: the app resolves `prefs` with defaults. */
export const notificationPreferencesSchema = obj({ prefs: obj({}).nullable() });

/**
 * POST /api/venue/bookings/cancel-question (R1125-F4): which of the bookings being cancelled ask
 * "Who cancelled?". The app asks it at the moment of the cancel, falling back to the detail's
 * `cancel_asks_who` when the call fails.
 */
export const cancelQuestionSchema = obj({ ask_booking_ids: z.array(str), message: str.nullable().optional() });

/**
 * GET /api/venue/client-erasure-requests (PLAT-30): clients who deleted their ResNeo account and
 * asked this business to delete their details, open ones newest first. Any staff may read them;
 * `can_resolve` says whether this one (an admin) may answer.
 */
export const clientErasureRequestsSchema = obj({
  requests: z.array(
    obj({ id: str, guest_id: str, client_name: str, requested_at: str, reason: opt(str) }),
  ),
  can_resolve: bool,
});

/** POST /api/venue/client-erasure-requests/[id]/erase and /keep (PLAT-30): the request, answered. */
export const clientErasureAnswerSchema = obj({
  success: z.literal(true),
  request_id: str,
  guest_id: str,
  status: z.enum(['erased', 'kept']),
});

/**
 * GET /api/venue/charges-off-warning (R1122-CS1): the paid services, classes and events clients
 * cannot book online while the business's Stripe account cannot take charges, with the warning's
 * words. `warning`, `title` and `message` are null when nothing is affected.
 */
export const chargesOffWarningSchema = obj({
  warning: obj({ services: z.array(str), classes: z.array(str), events: z.array(str) }).nullable(),
  title: strN,
  message: strN,
});

// ---------------------------------------------------------------------------------------------
// The app's next thirty calls (user experience fix plan 5.5), ranked by app call sites
// ---------------------------------------------------------------------------------------------

/**
 * PATCH /api/venue/bookings/[id] (status change, move): the booking row, which the app merges into
 * its `BookingDetail` cache, so the fields that type requires must stay the right type.
 */
export const bookingPatchSchema = obj({
  id: str,
  status: str,
  booking_date: str,
  booking_time: str,
  party_size: num,
  cash_deposit_to_settle: opt(obj({ amount_pence: num, booking_ids: z.array(str).optional() })),
  client_not_notified: bool.optional(),
  /** DD-3: true when the cancel held the client's message for Undo (`defer_cancellation_guest_notification`). */
  cancellation_notification_deferred: bool.optional(),
});

/**
 * POST and PATCH /api/venue/appointment-services: the saved service. The app reads the new
 * service's `id` after a create, and a collective save's `collective_sync` and `cleared_values`.
 */
export const serviceWriteSchema = obj({
  id: str,
  name: str,
  duration_minutes: num,
  collective_sync: opt(obj({ audit_event_id: opt(str) })),
  cleared_values: z.array(obj({ calendar_id: str })).optional(),
});

/** DELETE /api/venue/appointment-services: the app reads `dry_run` to tell a check from a delete. */
export const serviceDeleteSchema = obj({ success: bool.optional(), dry_run: bool.optional(), can_delete: bool.optional() });

/** PATCH /api/venue: the saved business; a collective host's sign-in rule save reads the version. */
export const venuePatchSchema = obj({ id: str, name: str, booking_settings_version: opt(num) });

const availabilitySlot = obj({ practitioner_id: str, start_time: str, service_id: str.optional(), duration_minutes: num.optional() });

/**
 * GET /api/booking/availability as the app calls it: staff slots for a move or a chain
 * (`practitioners[].slots`, read with no fallback), or a resource's times (`resources`).
 */
export const availabilitySchema = obj({
  date: str,
  venue_id: str,
  practitioners: z.array(obj({ id: str, name: str, slots: z.array(availabilitySlot) })).optional(),
  resources: z.array(obj({ id: str })).optional(),
  unavailable_reason: opt(str),
});

/** POST /api/venue/bookings/[id]/deposit: every action answers `success`; a link also its cancel time. */
export const depositActionSchema = obj({ success: bool, deposit_cancel_at: opt(str) });

/** PATCH /api/venue/collectives/[id]/members: the collective after the action; leaving adds a review. */
export const collectiveMemberActionSchema = obj({
  collective: obj({ id: str }).nullable().optional(),
  review: opt(obj({})),
  ok: bool.optional(),
});

/** POST /api/venue/collectives/[id]/offerings: what offering a service on the collective page did. */
export const collectiveOfferSchema = obj({
  item_id: opt(str),
  reoffered: bool.optional(),
  links: z.array(obj({ venue_id: str, venue_name: str, status: str })).optional(),
  host_calendar_count: opt(num),
  pending: z.array(z.unknown()).optional(),
  calendars: obj({ assigned: num, not_ready: z.array(obj({ venue_id: str, venue_name: str })), failed: z.array(obj({})) }).optional(),
});

const commissionFigures = {
  service_base_pence: num,
  service_commission_pence: num,
  product_base_pence: num,
  product_commission_pence: num,
  voucher_base_pence: num,
  voucher_commission_pence: num,
  total_commission_pence: num,
  tips_pence: num,
  sales_pence: num,
};

/** GET /api/venue/commission/report: the team report (read field by field), or `?mine=1`. */
export const commissionReportSchema = z.union([
  obj({
    from: str,
    to: str,
    calendar: obj({ id: str, name: str }).nullable(),
    source: str,
    vat_note: bool,
    rows: z.array(obj({ person_key: str, person_name: str, ...commissionFigures })),
    totals: obj(commissionFigures),
    lines: z.array(obj({ person_key: str, item_name: str, commission_pence: num })).nullable(),
    changed: opt(obj({ persons: z.array(str), lines: z.array(str) })),
    has_rates: bool,
    currency: str.optional(),
    receipt_prefix: str.optional(),
    can_export: bool,
  }),
  obj({
    mine: obj({ period: str, from: str, to: str, sales_pence: num, tips_pence: num, commission_pence: numN }),
    can: obj({ see_commission: bool }),
    venue: obj({ name: str, currency: str }),
  }),
]);

/** POST /api/venue/contacts/bulk: the app reads the block counts, with fallbacks. */
export const contactsBulkSchema = obj({
  results: z.array(obj({})).optional(),
  missing_ids: z.array(str).optional(),
  blocked: num.optional(),
  already_blocked: num.optional(),
});

const catalogueProductOption = obj({ id: str, name: strN, sku: strN, price_pence: num, track_stock: bool, on_hand: numN, available: numN });
const catalogueProduct = obj({ id: str, name: str, options: z.array(catalogueProductOption) });

/** GET /api/venue/pos/catalogue: the till's services and products, or one barcode's product. */
export const posCatalogueSchema = z.union([
  obj({
    services: z.array(
      obj({
        id: str,
        name: str,
        price_pence: numN,
        duration_minutes: num,
        options: z.array(obj({ id: str, name: str })),
        calendars: z.array(obj({ calendar_id: str, name: str })),
      }),
    ),
    favourites: z.array(obj({ id: str, item_type: str, item_id: str })),
    products: z.array(catalogueProduct).optional(),
    stock: obj({ track_stock: bool, sell_beyond_stock: bool }).optional(),
  }),
  obj({ product: catalogueProduct, option_id: str }),
]);

/** GET /api/venue/pos/settings: the checkout settings and who may change them, read with no fallback. */
export const posSettingsSchema = obj({
  settings: obj({ version: num, track_stock_enabled: bool }),
  staff_capability_map: z.record(z.string(), bool),
  capability_defaults: z.record(z.string(), z.unknown()),
  can: obj({ is_admin: bool, manage_settings: bool, edit_capabilities: bool }),
  venue: obj({ name: str, currency: str, timezone: str }).optional(),
});

/** GET /api/venue/retail/products: a page of products, each with its variants. */
export const retailProductsSchema = obj({
  total: num,
  items: z.array(obj({ id: str, name: str, variants: z.array(obj({ id: str, sku: strN, barcodes: z.array(str) })) })),
  can_edit: bool.optional(),
  track_stock_enabled: bool.optional(),
});

/** POST /api/venue/retail/stock/track-all: how many options and products now track stock. */
export const trackAllStockSchema = obj({ options: num, products: num.optional() });

/** GET /api/venue/schedule: the class, event and resource blocks of a date range. */
export const scheduleSchema = obj({
  blocks: z.array(
    obj({
      id: str,
      kind: z.enum(['event_ticket', 'class_session', 'resource_booking']),
      date: str,
      start_time: str,
      end_time: str,
      title: str,
      experience_event_id: opt(str),
    }),
  ),
});

/** GET /api/venue/guests: a page of the client list; `total_count` is read with no fallback. */
export const guestListSchema = obj({
  guests: z.array(
    obj({ id: str, first_name: strN, last_name: strN, email: strN, phone: strN, tags: z.array(str).nullable().optional(), blocked: bool.optional() }),
  ),
  total: num,
  page: num,
  limit: num,
  total_count: num,
});

/** GET /api/venue/compliance/types: the business's forms and checks. */
export const complianceTypesSchema = obj({
  types: z.array(obj({ id: str, name: str, category: str, result_type: str, is_active: bool, capture_methods: z.array(str).nullable().optional() })),
});

/** PATCH /api/venue/practitioners: the saved calendar (the app reads nothing of it but a refusal). */
export const practitionerPatchSchema = obj({ id: str, name: str });

/** PATCH /api/venue/classes: the saved class type or class (the app reads nothing of it). */
export const classPatchSchema = obj({ id: str });

/** PUT /api/venue/calendar-amended-hours: how many calendars were changed. */
export const amendedHoursWriteSchema = obj({ updated: num, calendar_ids: z.array(str) });

/** POST /api/venue/bookings/[id]/message: sent or not, and why not. A 502 has the same shape. */
export const bookingMessageSchema = obj({ success: bool, errors: z.array(str).optional() });

const complianceRecordRef = obj({ id: str, status: str, captured_at: str });

/** GET /api/venue/bookings/[id]/compliance: each requirement's state and the client's records. */
export const bookingComplianceSchema = obj({
  applicable: bool,
  requirements: z.array(
    obj({
      requirement: obj({ id: str, compliance_type_id: str, compliance_type_name: str, enforcement: str }),
      state: z.enum(['satisfied', 'expiring_soon', 'expired', 'missing', 'not_applicable']),
      lock_blocked: bool,
      matching_record: complianceRecordRef.nullable(),
      latest_record: complianceRecordRef.nullable(),
    }),
  ),
  records: z.array(obj({ id: str, compliance_type_id: str, status: str, captured_at: str })),
  linked: bool.optional(),
});

/** POST /api/account/password: done. The app reads `ok` or `success`. */
export const passwordSetSchema = obj({ ok: bool.optional(), success: bool.optional() });

const accountCard = obj({ kind: z.enum(['card_on_file', 'till_card']), id: str, venue_id: strN, label: str });

/**
 * GET /api/account/payment-methods: with `?venue_id=` that business's saved cards; without, the
 * cards grouped by business or collective, with where a card can be added.
 */
export const accountPaymentMethodsSchema = obj({
  payment_methods: z.array(obj({ id: str, brand: strN, last4: strN, exp_month: numN, exp_year: numN })),
  groups: z
    .array(obj({ key: str, kind: z.enum(['business', 'collective']), name: str, members: z.array(obj({ venue_id: str, name: str })), cards: z.array(accountCard) }))
    .optional(),
  add_targets: z.array(obj({ key: str, kind: str, name: str, guest_id: str })).optional(),
});

/** DELETE /api/account/payment-methods/[venueId]/[paymentMethodId]: removed. */
export const paymentMethodRemoveSchema = obj({ ok: bool });

/** POST /api/v1/me/devices: the push registration; the app keeps its id. */
export const deviceRegisterSchema = obj({ device: obj({ id: str }) });

/** GET /api/v1/me/payments: the customer's payments and refunds. */
export const accountPaymentsSchema = obj({
  payments: z.array(obj({ id: str, booking_id: strN, venue_id: str, status: str, amount_pence: num, currency: strN, created_at: str })),
});

/** GET /api/v1/me/sites: the site picker; `sites`, `pending_invites` and `overview_eligible` are read with no fallback. */
export const meSitesSchema = obj({
  home_venue_id: strN,
  active_venue_id: opt(str),
  sites: z.array(obj({ venue_id: str, name: str, role: z.enum(['admin', 'staff']), role_key: str, is_owner: bool, onboarding_complete: bool })),
  pending_invites: z.array(obj({ staff_id: str, venue_id: str, venue_name: str, role_key: str, invited_at: strN })),
  overview_eligible: bool,
});

// ---------------------------------------------------------------------------------------------
// The registry: which schema answers which request
// ---------------------------------------------------------------------------------------------

export type ContractMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ResponseContract {
  method: ContractMethod;
  /** The route's path as its folder names it: `/api/venue/bookings/[id]`. */
  path: string;
  /** For a 2xx or 3xx answer. */
  success: z.ZodTypeAny;
  /** For a 4xx or 5xx answer. */
  error: z.ZodTypeAny;
}

const contract = (method: ContractMethod, path: string, success: z.ZodTypeAny, error: z.ZodTypeAny = apiErrorSchema): ResponseContract => ({
  method,
  path,
  success,
  error,
});

/** The create routes (the table walk-in went in P5.1 step 4), then the app's twenty most used routes (plan P4.5, in its order). */
export const RESPONSE_CONTRACTS: readonly ResponseContract[] = [
  contract('POST', '/api/booking/create', bookingCreateSchema),
  contract('POST', '/api/booking/create-group', groupedCreateSchema),
  contract('POST', '/api/booking/create-multi-service', groupedCreateSchema),
  contract('POST', '/api/venue/bookings', venueBookingCreateSchema),
  contract('POST', '/api/venue/bookings/quote', bookingQuoteSchema),
  contract('GET', '/api/venue/bookings/[id]', bookingDetailSchema),
  contract('GET', '/api/venue/appointment-services', appointmentServicesSchema),
  contract('GET', '/api/venue/practitioners', practitionersSchema),
  contract('GET', '/api/venue/bookings/list', bookingsListSchema),
  contract('GET', '/api/venue', venueBootstrapSchema),
  contract('GET', '/api/venue/compliance/requirements', complianceRequirementsSchema),
  contract('GET', '/api/venue/calendar-amended-hours', amendedHoursSchema),
  contract('GET', '/api/venue/practitioner-leave', practitionerLeaveSchema),
  contract('GET', '/api/venue/visits/[groupBookingId]/charge-no-show', noShowChargesSchema),
  contract(
    'POST',
    '/api/venue/visits/[groupBookingId]/charge-no-show',
    noShowPostResultSchema,
    z.union([noShowChargeResultSchema, apiErrorSchema]),
  ),
  contract('GET', '/api/venue/classes', classesSchema),
  contract('GET', '/api/venue/service-categories', serviceCategoriesSchema),
  contract('POST', '/api/venue/service-categories', serviceCategoryWriteSchema),
  contract('PATCH', '/api/venue/service-categories', serviceCategoryWriteSchema),
  contract('GET', '/api/venue/reports/payouts', payoutsSchema),
  contract('GET', '/api/venue/reports/sms-usage', smsUsageReportSchema),
  contract('PATCH', '/api/venue/addon-groups/[id]', addonGroupUpsertSchema),
  contract('DELETE', '/api/venue/addon-groups/[id]', addonGroupDeleteSchema),
  contract('GET', '/api/venue/collectives/[id]/offerings', collectiveOfferingsSchema),
  contract('GET', '/api/venue/compliance/types/[id]', complianceTypeSchema),
  contract('GET', '/api/v1/me/profile', meProfileSchema),
  contract('PATCH', '/api/v1/me/profile', meProfileSchema),
  contract('GET', '/api/venue/experience-events', experienceEventsSchema),
  contract('GET', '/api/venue/notifications/preferences', notificationPreferencesSchema),
  contract('PATCH', '/api/venue/notifications/preferences', notificationPreferencesSchema),
  contract('GET', '/api/venue/resources', resourcesSchema),
  contract('POST', '/api/venue/bookings/[id]/charge', bookingChargeSchema),
  contract('POST', '/api/venue/bookings/cancel-question', cancelQuestionSchema),
  contract('GET', '/api/venue/client-erasure-requests', clientErasureRequestsSchema),
  contract('POST', '/api/venue/client-erasure-requests/[id]/erase', clientErasureAnswerSchema),
  contract('POST', '/api/venue/client-erasure-requests/[id]/keep', clientErasureAnswerSchema),
  contract('GET', '/api/venue/charges-off-warning', chargesOffWarningSchema),
  // The app's next thirty calls by call sites (user experience fix plan 5.5).
  contract('PATCH', '/api/venue/bookings/[id]', bookingPatchSchema),
  contract('PATCH', '/api/venue/appointment-services', serviceWriteSchema),
  contract('PATCH', '/api/venue', venuePatchSchema),
  contract('DELETE', '/api/venue/appointment-services', serviceDeleteSchema),
  contract('GET', '/api/booking/availability', availabilitySchema),
  contract('POST', '/api/venue/appointment-services', serviceWriteSchema),
  contract('POST', '/api/venue/bookings/[id]/deposit', depositActionSchema),
  contract('PATCH', '/api/venue/collectives/[id]/members', collectiveMemberActionSchema),
  contract('POST', '/api/venue/collectives/[id]/offerings', collectiveOfferSchema),
  contract('GET', '/api/venue/commission/report', commissionReportSchema),
  contract('POST', '/api/venue/contacts/bulk', contactsBulkSchema),
  contract('GET', '/api/venue/pos/catalogue', posCatalogueSchema),
  contract('GET', '/api/venue/pos/settings', posSettingsSchema),
  contract('GET', '/api/venue/retail/products', retailProductsSchema),
  contract('POST', '/api/venue/retail/stock/track-all', trackAllStockSchema),
  contract('GET', '/api/venue/schedule', scheduleSchema),
  contract('GET', '/api/venue/guests', guestListSchema),
  contract('GET', '/api/venue/compliance/types', complianceTypesSchema),
  contract('PATCH', '/api/venue/practitioners', practitionerPatchSchema),
  contract('PATCH', '/api/venue/classes', classPatchSchema),
  contract('PUT', '/api/venue/calendar-amended-hours', amendedHoursWriteSchema),
  contract('GET', '/api/venue/bookings/[id]/summary', bookingDetailSchema),
  contract('GET', '/api/venue/calendar-grid', calendarGridSchema),
  contract('POST', '/api/venue/bookings/[id]/message', bookingMessageSchema, z.union([bookingMessageSchema, apiErrorSchema])),
  contract('GET', '/api/venue/bookings/[id]/compliance', bookingComplianceSchema),
  contract('POST', '/api/account/password', passwordSetSchema),
  contract('GET', '/api/account/payment-methods', accountPaymentMethodsSchema),
  contract('DELETE', '/api/account/payment-methods/[venueId]/[paymentMethodId]', paymentMethodRemoveSchema),
  contract('POST', '/api/v1/me/devices', deviceRegisterSchema),
  contract('GET', '/api/v1/me/payments', accountPaymentsSchema),
  contract('GET', '/api/v1/me/sites', meSitesSchema),
];

/** `/api/venue/bookings/abc?x=1` or a full URL, as its path segments. */
function pathSegments(pathOrUrl: string): string[] {
  const noOrigin = pathOrUrl.replace(/^[a-z]+:\/\/[^/]+/i, '');
  const path = noOrigin.split(/[?#]/)[0] ?? '';
  return path.split('/').filter((s) => s !== '');
}

/** How many of a pattern's segments are `[param]`s; null when it does not match. */
function dynamicSegmentsMatched(pattern: string, segments: string[]): number | null {
  const parts = pattern.split('/').filter((s) => s !== '');
  if (parts.length !== segments.length) return null;
  let dynamic = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    if (/^\[[^\]]+\]$/.test(part)) {
      dynamic++;
      continue;
    }
    if (part !== segments[i]) return null;
  }
  return dynamic;
}

/**
 * The contract for a request: same method, and the path pattern that matches with the fewest
 * `[param]` segments, so `/bookings/list` wins over `/bookings/[id]`. Null when none is written.
 */
export function findResponseContract(method: string, pathOrUrl: string): ResponseContract | null {
  const verb = method.toUpperCase();
  const segments = pathSegments(pathOrUrl);
  let best: ResponseContract | null = null;
  let bestDynamic = Infinity;
  for (const c of RESPONSE_CONTRACTS) {
    if (c.method !== verb) continue;
    const dynamic = dynamicSegmentsMatched(c.path, segments);
    if (dynamic !== null && dynamic < bestDynamic) {
      best = c;
      bestDynamic = dynamic;
    }
  }
  return best;
}

export interface ResponseMismatch {
  contract: ResponseContract;
  /** `path.to.field: message`, one per zod issue. */
  issues: string[];
}

/**
 * Check one answer against its contract: the success schema below 400, the refusal schema from
 * 400. Null when it matches, or when no contract covers the request.
 */
export function checkResponse(method: string, pathOrUrl: string, status: number, body: unknown): ResponseMismatch | null {
  const found = findResponseContract(method, pathOrUrl);
  if (!found) return null;
  const parsed = (status >= 400 ? found.error : found.success).safeParse(body);
  if (parsed.success) return null;
  const issues = parsed.error.issues.map((i) => `${i.path.length ? i.path.map(String).join('.') : '(body)'}: ${i.message}`);
  return { contract: found, issues };
}

/**
 * GET /api/venue/guests/[guestId]/shared: a shared client's other businesses, their figures, the
 * person's upcoming bookings there and their imported history counted once
 * (Docs/collective-visits-and-upcoming-plan.md §3.5, §4). `upcoming`, `upcomingMore` and
 * `importedHistory` are new on 10 Dec 2026, so the app reads them with a fallback.
 */
export const sharedGuestSchema = obj({
  alsoAt: z.array(obj({ venueId: str, name: str })),
  across: z.array(
    obj({
      venueId: str,
      name: str,
      visits: num,
      lastVisit: strN,
      noShows: num,
      services: z.array(str),
    }),
  ),
  sharedUntil: obj({ collectiveName: str, date: str }).nullable(),
  canSeparate: bool,
  upcoming: z
    .array(
      obj({
        bookingId: str,
        groupBookingId: strN,
        venueId: str,
        venueName: str,
        date: str,
        time: strN,
        endTime: strN,
        services: z.array(str),
        calendarName: strN,
        status: str,
        cardState: z.enum(['protected', 'waiting', 'not_needed', 'charged']).nullable(),
        canOpen: bool,
        linkAct: z.enum(['none', 'edit_existing', 'create_edit_cancel']).nullable().optional(),
      }),
    )
    .optional(),
  upcomingMore: num.optional(),
  importedHistory: opt(obj({ visits: num, sources: num })),
});
