/**
 * The service form's values on the Services screen (codebase health plan 5.5, services): what the
 * form opens with for a saved service (`formFromService`) or a new one (`blankForm`), and the body
 * a checked form saves (`serviceSaveBody`). Pure; moved verbatim from `openEdit`, `openCreate` and
 * `handleSave` in `app/(app)/manage/services.tsx`.
 */
import type { Dispatch, SetStateAction } from 'react';

import type { AddonLink } from '@/components/manage/AddonLinksEditor';
import { variantDraftsFromService, type DraftVariant } from '@/components/manage/VariantsEditor';
import { toScheduleV2 } from '@/components/services/ServiceCustomAvailabilityEditor';
import { normalizeMeetingUrl } from '@/components/services/ServiceLocationSection';
import {
  processingBlocksToDrafts,
  type ProcessingBlockDraft,
} from '@/components/services/ProcessingTimeBlocksEditor';
import {
  DEFAULT_BOOKING_INTERVAL_MINUTES,
  bookingStartFingerprint,
  normalizeBookingIntervalMinutes,
  sanitizeBookingStartTimes,
  type normalizeBookingStartForStorage,
} from '@/lib/appointments/booking-interval';
import { cardHoldFeePercentOf } from '@/lib/booking/card-hold-fee';
import { penceToPoundsInput } from '@/lib/format';
import type { VariantWriteInput } from '@/lib/queries/useServicesManage';
import {
  COLOUR_OPTIONS,
  DEFAULT_STAFF_MAY,
  processingFingerprint,
  type CardHoldFeeMode,
  type StaffMayState,
} from '@/lib/services/service-form-options';
import { isStaffOnlyService } from '@/lib/services/staff-only';
import type {
  ManagedService,
  ProcessingTimeBlock,
  ServiceCustomScheduleV2,
  ServiceLocationType,
  ServicePaymentRequirement,
} from '@/types/services-manage';

/** Everything the service sheet holds, shared between edit and create. */
export interface ServiceFormValues {
  name: string;
  description: string;
  /** Null until the form has loaded the service's value, so an untouched form never sends it. */
  recordTemplate: string | null;
  duration: string;
  buffer: string;
  price: string;
  deposit: string;
  paymentReq: ServicePaymentRequirement;
  /** A card hold's fee: a fixed amount (the deposit box) or a whole percent of the price plus add-ons. */
  holdFeeMode: CardHoldFeeMode;
  holdFeePercent: string;
  colour: string;
  /** Category heading on the booking pages (admin-only; null = none). */
  categoryId: string | null;
  advanceDays: string;
  noticeHours: string;
  cancelHours: string;
  sameDay: boolean;
  /**
   * Booking start (admin-only). `null` marks = unrestricted; `null` start times =
   * interval mode, any list (even empty, mid-edit) = fixed times of day.
   */
  bookingInterval: number;
  bookingMinuteMarks: number[] | null;
  bookingStartTimes: string[] | null;
  initialBookingStartKey: string;
  practitionerIds: string[];
  isActive: boolean;
  /** Admin-only: "Staff bookings only" (is_bookable_online = false), web parity. */
  staffOnly: boolean;
  /** Admin-only: staff override permissions. */
  staffMay: StaffMayState;
  locationType: ServiceLocationType;
  meetingUrl: string;
  meetingInfo: string;
  urlError: string | null;
  /** Processing-time blocks (admin-only). Seeded from the service; only sent when changed. */
  processingDrafts: ProcessingBlockDraft[];
  initialProcessingKey: string;
  /** The length the drafts are fitted to, and the length the form opened with (R29-11). */
  processingFitDuration: number | null;
  initialDurationMinutes: number | null;
  /** Custom availability (stretch): versioned schedule + enabled flag. */
  customAvailEnabled: boolean;
  customSchedule: ServiceCustomScheduleV2;
  initialCustomKey: string;
  /** Service options (variants) + linked add-on groups, edited inline and sent with the save (admin). */
  variantDrafts: DraftVariant[];
  expandedVariantKey: string | null;
  addonLinks: AddonLink[];
  /** The follow-on groups asked after this service; null until changed, so a save leaves them alone. */
  followOnIds: string[] | null;
}

/** Each value's state setter, named as the screen's `useState` pairs are (`name` → `setName`). */
export type ServiceFormSetters = {
  [K in keyof ServiceFormValues as `set${Capitalize<K>}`]: Dispatch<SetStateAction<ServiceFormValues[K]>>;
};

/** The live form: every value with its setter. */
export type ServiceFormState = ServiceFormValues & ServiceFormSetters;

/** The form for a saved service, offered on `linked` calendars. */
export function formFromService(service: ManagedService, linked: string[]): ServiceFormValues {
  const seededPercent = cardHoldFeePercentOf(service);
  const seededInterval = normalizeBookingIntervalMinutes(
    service.booking_interval_minutes ?? DEFAULT_BOOKING_INTERVAL_MINUTES,
  );
  const seededMarks = service.booking_minute_marks ?? null;
  // Only a non-empty stored list means fixed-time mode; the API normalises an
  // empty one to NULL, so anything else seeds the interval grid.
  const seededTimes = sanitizeBookingStartTimes(service.booking_start_times);
  const seededStartTimes = seededTimes.length > 0 ? seededTimes : null;
  const seededProcessing = processingBlocksToDrafts(service.processing_time_blocks);
  const seededSchedule = toScheduleV2(service.custom_working_hours);
  const seededEnabled = service.custom_availability_enabled === true;
  return {
    name: service.name,
    description: service.description ?? '',
    // An older server sends no template: leave it out of the save rather than clear it.
    recordTemplate:
      service.treatment_record_template === undefined ? null : (service.treatment_record_template ?? ''),
    duration: String(service.duration_minutes),
    buffer: String(service.buffer_minutes ?? 0),
    price: penceToPoundsInput(service.price_pence),
    deposit: penceToPoundsInput(service.deposit_pence),
    paymentReq: service.payment_requirement ?? 'none',
    holdFeeMode: seededPercent != null ? 'percent' : 'fixed',
    holdFeePercent: seededPercent != null ? String(seededPercent) : '',
    colour: service.colour ?? COLOUR_OPTIONS[0]!,
    categoryId: service.category_id ?? null,
    advanceDays: String(service.max_advance_booking_days ?? 90),
    noticeHours: String(service.min_booking_notice_hours ?? 1),
    cancelHours: String(service.cancellation_notice_hours ?? 48),
    sameDay: service.allow_same_day_booking !== false,
    bookingInterval: seededInterval,
    bookingMinuteMarks: seededMarks,
    bookingStartTimes: seededStartTimes,
    initialBookingStartKey: bookingStartFingerprint(seededInterval, seededMarks, seededStartTimes),
    practitionerIds: linked,
    isActive: service.is_active !== false,
    staffOnly: isStaffOnlyService(service),
    staffMay: {
      name: service.staff_may_customize_name ?? false,
      description: service.staff_may_customize_description ?? false,
      duration: service.staff_may_customize_duration ?? false,
      buffer: service.staff_may_customize_buffer ?? false,
      price: service.staff_may_customize_price ?? false,
      deposit: service.staff_may_customize_deposit ?? false,
      colour: service.staff_may_customize_colour ?? false,
    },
    locationType: service.location_type ?? 'business_venue',
    meetingUrl: service.online_meeting_url ?? '',
    meetingInfo: service.online_meeting_info ?? '',
    urlError: null,
    processingDrafts: seededProcessing,
    initialProcessingKey: processingFingerprint(seededProcessing),
    processingFitDuration: service.duration_minutes,
    initialDurationMinutes: service.duration_minutes,
    customAvailEnabled: seededEnabled,
    customSchedule: seededSchedule,
    initialCustomKey: seededEnabled ? JSON.stringify(seededSchedule.rules) : 'disabled',
    // Seed inline options + add-on links from the service (replace-on-save fidelity).
    variantDrafts: variantDraftsFromService(service.variants ?? []),
    expandedVariantKey: null,
    addonLinks: [...(service.addon_groups ?? [])]
      .sort((a, b) => (a.link_sort_order ?? 0) - (b.link_sort_order ?? 0))
      .map((entry) => ({ id: entry.group.id, name: entry.group.name })),
    followOnIds: null,
  };
}

/**
 * The form for a new service, offered on `calendarIds`: every calendar the user can offer it on,
 * the full roster for an admin and only the staff member's managed calendars otherwise (web parity).
 */
export function blankForm(calendarIds: string[]): ServiceFormValues {
  return {
    name: '',
    description: '',
    recordTemplate: '',
    duration: '30',
    buffer: '0',
    price: '',
    deposit: '',
    paymentReq: 'none',
    holdFeeMode: 'fixed',
    holdFeePercent: '',
    colour: COLOUR_OPTIONS[0]!,
    categoryId: null,
    advanceDays: '90',
    noticeHours: '1',
    cancelHours: '48',
    sameDay: true,
    bookingInterval: DEFAULT_BOOKING_INTERVAL_MINUTES,
    bookingMinuteMarks: null,
    bookingStartTimes: null,
    initialBookingStartKey: bookingStartFingerprint(DEFAULT_BOOKING_INTERVAL_MINUTES, null, null),
    practitionerIds: calendarIds,
    isActive: true,
    staffOnly: false,
    staffMay: DEFAULT_STAFF_MAY,
    locationType: 'business_venue',
    meetingUrl: '',
    meetingInfo: '',
    urlError: null,
    processingDrafts: [],
    initialProcessingKey: '[]',
    processingFitDuration: 30,
    initialDurationMinutes: null,
    customAvailEnabled: false,
    customSchedule: { version: 2, rules: [] },
    initialCustomKey: 'disabled',
    variantDrafts: [],
    expandedVariantKey: null,
    addonLinks: [],
    followOnIds: null,
  };
}

/** The values `handleSave` has checked, from which the body is built. */
export interface ServiceSaveChecked {
  durationMinutes: number;
  bufferMinutes: number;
  /** The service's price: the primary option's with options, else the form's; null for none. */
  pricePence: number | null;
  depositPence: number | null;
  /** A whole percent with a card hold set as a percentage, else null. */
  holdPercent: number | null;
  holdFeeIsPercent: boolean;
  advance: number;
  notice: number;
  cancel: number;
  builtVariants: VariantWriteInput[];
  /** Undefined when the parent's processing blocks are not to be sent. */
  processingToSend: ProcessingTimeBlock[] | undefined;
  customChanged: boolean;
  scheduleToSend: ServiceCustomScheduleV2 | null;
  bookingStart: ReturnType<typeof normalizeBookingStartForStorage> | null;
  bookingStartChanged: boolean;
}

export type ServiceSaveBodyInput = ServiceSaveChecked &
  Pick<
    ServiceFormValues,
    | 'name'
    | 'description'
    | 'paymentReq'
    | 'colour'
    | 'isActive'
    | 'sameDay'
    | 'categoryId'
    | 'staffOnly'
    | 'staffMay'
    | 'locationType'
    | 'meetingUrl'
    | 'meetingInfo'
    | 'recordTemplate'
    | 'addonLinks'
    | 'followOnIds'
    | 'customAvailEnabled'
  > & {
    isAdmin: boolean;
    treatmentRecordsOn: boolean;
    /** An edit of a service that has a price now, so a blank box clears it. */
    editingPricedService: boolean;
    /** Whether a staff permission box saves on (a box the form has locked saves off). */
    staffMaySends: (key: keyof StaffMayState) => boolean;
  };

/** The body of a checked form: the fields every save sends, and the admin-only relations. */
export function serviceSaveBody(input: ServiceSaveBodyInput) {
  const {
    holdFeeIsPercent,
    paymentReq,
    depositPence,
    name,
    description,
    durationMinutes,
    bufferMinutes,
    pricePence,
    editingPricedService,
    holdPercent,
    colour,
    isActive,
    advance,
    notice,
    cancel,
    sameDay,
    isAdmin,
    categoryId,
    staffOnly,
    staffMaySends,
    staffMay,
    locationType,
    meetingUrl,
    meetingInfo,
    treatmentRecordsOn,
    recordTemplate,
    builtVariants,
    addonLinks,
    followOnIds,
    processingToSend,
    customChanged,
    customAvailEnabled,
    scheduleToSend,
    bookingStartChanged,
    bookingStart,
  } = input;

  // Web parity (appointment-service-form-to-payload.ts): only persist a deposit
  // when "Custom deposit" or "Card hold" is the chosen payment mode (card holds
  // store the no-show fee in the same deposit_pence column). Any other choice
  // zeroes it so a value typed earlier can't linger on the service after
  // switching mode (which would otherwise show a phantom deposit and confuse
  // refund logic).
  // A card hold set as a percentage stores no fixed fee (web contract: deposit_pence null).
  const depositToSend = holdFeeIsPercent
    ? null
    : paymentReq === 'deposit' || paymentReq === 'card_hold'
      ? (depositPence ?? 0)
      : 0;

  const shared = {
    name: name.trim(),
    description: description.trim() || null,
    duration_minutes: durationMinutes,
    buffer_minutes: bufferMinutes,
    /**
     * A blank price box means no price. Since web QA FC-3 (2026-09-23) the
     * PATCH takes null to clear one, and before that a blank box silently kept
     * the old price. Null is sent only when an edit empties a price the service
     * had: an older server refuses null ("Invalid request"), so a service that
     * was already unpriced keeps omitting it and its saves keep working.
     */
    price_pence: pricePence ?? (editingPricedService ? null : undefined),
    deposit_pence: depositToSend,
    // A whole percent with a card hold set as a percentage, else null: switching back to a
    // fixed fee, or away from a card hold, clears it.
    card_hold_fee_percent: holdPercent,
    payment_requirement: paymentReq,
    colour,
    is_active: isActive,
    max_advance_booking_days: advance,
    min_booking_notice_hours: notice,
    cancellation_notice_hours: cancel,
    allow_same_day_booking: sameDay,
    // Admin-only: staff permission flags (always sent when admin to allow clearing them)
    ...(isAdmin ? {
      // Category heading; null clears it. Sent with every admin save so
      // "None" persists (the API treats an omitted key as untouched).
      category_id: categoryId,
      // Sent with every admin save, as the web does, so turning it off persists.
      is_bookable_online: !staffOnly,
      // A box the form has locked saves off, as the server stores it (CQ-05, CQ-12).
      staff_may_customize_name: staffMaySends('name'),
      staff_may_customize_description: staffMaySends('description'),
      staff_may_customize_duration: staffMaySends('duration'),
      staff_may_customize_buffer: staffMaySends('buffer'),
      staff_may_customize_price: staffMaySends('price'),
      staff_may_customize_deposit: staffMay.deposit,
      staff_may_customize_colour: staffMay.colour,
      // Location — always sent when admin so a switch back to venue/online clears
      // the right fields server-side. The API ignores the meeting fields unless online.
      location_type: locationType,
      online_meeting_url: locationType === 'online' ? normalizeMeetingUrl(meetingUrl) || null : null,
      online_meeting_info:
        locationType === 'online' ? (meetingInfo.trim() || null) : null,
      // Treatment record starter text (TR27): only while the feature is on and the form loaded it.
      ...(treatmentRecordsOn && recordTemplate !== null
        ? { treatment_record_template: recordTemplate.trim() || null }
        : {}),
    } : {}),
  };

  // Admin-only relations + replace-semantics sections. Variants + add-on links go
  // out with every admin save (web parity) so the inline edits actually persist —
  // the API replaces each array wholesale and the seeds carry existing ids.
  const adminExtras = isAdmin
    ? {
        variants: builtVariants,
        addon_group_links: addonLinks.map((g, index) => ({
          addon_group_id: g.id,
          sort_order: index,
        })),
        // Only once changed in the form (web parity): an untouched form never rewrites the links.
        ...(followOnIds ? { follow_on_group_ids: followOnIds } : {}),
        ...(processingToSend !== undefined ? { processing_time_blocks: processingToSend } : {}),
        ...(customChanged
          ? {
              custom_availability_enabled: customAvailEnabled,
              custom_working_hours: scheduleToSend,
            }
          : {}),
        // Booking start — sent only when the editor changed it from the form
        // default; the server normalizes + defaults to 15/unrestricted, so an
        // untouched form correctly omits these. All three go together: the API
        // resolves an omitted one from the stored row, so sending a partial set
        // would silently keep a mode the user just switched away from.
        ...(bookingStartChanged && bookingStart
          ? {
              booking_interval_minutes: bookingStart.booking_interval_minutes,
              booking_minute_marks: bookingStart.booking_minute_marks,
              booking_start_times: bookingStart.booking_start_times,
            }
          : {}),
      }
    : {};

  return { depositToSend, shared, adminExtras };
}
