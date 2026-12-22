/**
 * The Services screen's service form state (codebase health plan 5.5, services): the values the
 * edit and create sheet holds, each a `useState` in the order the screen declared them, the duration
 * box's re-fit of the processing periods, and `applyForm`, which fills the whole form at once (from
 * `formFromService` or `blankForm`). Moved verbatim from `app/(app)/manage/services.tsx`.
 */
import { useCallback, useState } from 'react';

import type { AddonLink } from '@/components/manage/AddonLinksEditor';
import type { DraftVariant } from '@/components/manage/VariantsEditor';
import {
  refitProcessingDrafts,
  type ProcessingBlockDraft,
} from '@/components/services/ProcessingTimeBlocksEditor';
import { DEFAULT_BOOKING_INTERVAL_MINUTES, bookingStartFingerprint } from '@/lib/appointments/booking-interval';
import type { ServiceFormState, ServiceFormValues } from '@/lib/services/service-form';
import { serviceFormKey } from '@/lib/services/service-form-changed';
import {
  COLOUR_OPTIONS,
  DEFAULT_STAFF_MAY,
  type CardHoldFeeMode,
  type StaffMayState,
} from '@/lib/services/service-form-options';
import type {
  ServiceCustomScheduleV2,
  ServiceLocationType,
  ServicePaymentRequirement,
} from '@/types/services-manage';

export function useServiceEditForm(): ServiceFormState & {
  applyForm: (form: ServiceFormValues) => void;
  handleDurationChange: (text: string) => void;
  /** Something differs from what the form was last filled with, so closing it would lose work. */
  isChanged: boolean;
} {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  // Null until the form has loaded the service's value, so an untouched form never sends it.
  const [recordTemplate, setRecordTemplate] = useState<string | null>(null);
  const [duration, setDuration] = useState('');
  const [buffer, setBuffer] = useState('0');
  const [price, setPrice] = useState('');
  const [deposit, setDeposit] = useState('');
  const [paymentReq, setPaymentReq] = useState<ServicePaymentRequirement>('none');
  // A card hold's fee: a fixed amount (the deposit box) or a whole percent of the price plus add-ons.
  const [holdFeeMode, setHoldFeeMode] = useState<CardHoldFeeMode>('fixed');
  const [holdFeePercent, setHoldFeePercent] = useState('');
  const [colour, setColour] = useState(COLOUR_OPTIONS[0]!);
  // Category heading on the booking pages (admin-only; null = none).
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [advanceDays, setAdvanceDays] = useState('90');
  const [noticeHours, setNoticeHours] = useState('1');
  const [cancelHours, setCancelHours] = useState('48');
  const [sameDay, setSameDay] = useState(true);
  // Booking start (admin-only). `null` marks = unrestricted; `null` start times =
  // interval mode, any list (even empty, mid-edit) = fixed times of day.
  const [bookingInterval, setBookingInterval] = useState(DEFAULT_BOOKING_INTERVAL_MINUTES);
  const [bookingMinuteMarks, setBookingMinuteMarks] = useState<number[] | null>(null);
  const [bookingStartTimes, setBookingStartTimes] = useState<string[] | null>(null);
  const [initialBookingStartKey, setInitialBookingStartKey] = useState(
    bookingStartFingerprint(DEFAULT_BOOKING_INTERVAL_MINUTES, null, null),
  );
  const [practitionerIds, setPractitionerIds] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);
  // Admin-only: "Staff bookings only" (is_bookable_online = false), web parity.
  const [staffOnly, setStaffOnly] = useState(false);
  // Admin-only: staff override permissions
  const [staffMay, setStaffMay] = useState<StaffMayState>(DEFAULT_STAFF_MAY);
  // Location / online-meeting
  const [locationType, setLocationType] = useState<ServiceLocationType>('business_venue');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [meetingInfo, setMeetingInfo] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  // Processing-time blocks (admin-only). Seeded from the service; only sent when changed.
  const [processingDrafts, setProcessingDrafts] = useState<ProcessingBlockDraft[]>([]);
  const [initialProcessingKey, setInitialProcessingKey] = useState('[]');
  /**
   * The length the drafts are fitted to, and the length the form opened with
   * (R29-11). Editing the duration re-fits the drafts (a tail keeps its distance
   * from the end) and the save sends the blocks whenever the length changed:
   * the server validates the STORED blocks against the new length and, since web
   * #187, canonicalises a block reaching the end into a shorter service plus a
   * tail, which put a lengthened service straight back to its old length.
   */
  const [processingFitDuration, setProcessingFitDuration] = useState<number | null>(null);
  const [initialDurationMinutes, setInitialDurationMinutes] = useState<number | null>(null);
  const handleDurationChange = (text: string) => {
    setDuration(text);
    const next = Number(text);
    if (!Number.isInteger(next) || next < 5) return;
    if (processingFitDuration != null && next !== processingFitDuration) {
      setProcessingDrafts((drafts) => refitProcessingDrafts(drafts, processingFitDuration, next));
    }
    setProcessingFitDuration(next);
  };
  // Custom availability (stretch) — versioned schedule + enabled flag.
  const [customAvailEnabled, setCustomAvailEnabled] = useState(false);
  const [customSchedule, setCustomSchedule] = useState<ServiceCustomScheduleV2>({
    version: 2,
    rules: [],
  });
  const [initialCustomKey, setInitialCustomKey] = useState('disabled');
  // Service options (variants) + linked add-on groups — edited inline in the form
  // and sent with the create/update payload (admin only; replace semantics on the API).
  const [variantDrafts, setVariantDrafts] = useState<DraftVariant[]>([]);
  const [expandedVariantKey, setExpandedVariantKey] = useState<string | null>(null);
  const [addonLinks, setAddonLinks] = useState<AddonLink[]>([]);
  /** The follow-on groups asked after this service; null until changed, so a save leaves them alone. */
  const [followOnIds, setFollowOnIds] = useState<string[] | null>(null);
  /** What the form was last filled with, for `isChanged`. */
  const [openedKey, setOpenedKey] = useState<string | null>(null);
  /** Fill the whole form at once: a saved service's values, or a new one's (`lib/services/service-form`). */
  const applyForm = useCallback((form: ServiceFormValues) => {
    setOpenedKey(serviceFormKey(form));
    setName(form.name);
    setDescription(form.description);
    setRecordTemplate(form.recordTemplate);
    setDuration(form.duration);
    setBuffer(form.buffer);
    setPrice(form.price);
    setDeposit(form.deposit);
    setPaymentReq(form.paymentReq);
    setHoldFeeMode(form.holdFeeMode);
    setHoldFeePercent(form.holdFeePercent);
    setColour(form.colour);
    setCategoryId(form.categoryId);
    setAdvanceDays(form.advanceDays);
    setNoticeHours(form.noticeHours);
    setCancelHours(form.cancelHours);
    setSameDay(form.sameDay);
    setBookingInterval(form.bookingInterval);
    setBookingMinuteMarks(form.bookingMinuteMarks);
    setBookingStartTimes(form.bookingStartTimes);
    setInitialBookingStartKey(form.initialBookingStartKey);
    setPractitionerIds(form.practitionerIds);
    setIsActive(form.isActive);
    setStaffOnly(form.staffOnly);
    setStaffMay(form.staffMay);
    setLocationType(form.locationType);
    setMeetingUrl(form.meetingUrl);
    setMeetingInfo(form.meetingInfo);
    setUrlError(form.urlError);
    setProcessingDrafts(form.processingDrafts);
    setInitialProcessingKey(form.initialProcessingKey);
    setProcessingFitDuration(form.processingFitDuration);
    setInitialDurationMinutes(form.initialDurationMinutes);
    setCustomAvailEnabled(form.customAvailEnabled);
    setCustomSchedule(form.customSchedule);
    setInitialCustomKey(form.initialCustomKey);
    setVariantDrafts(form.variantDrafts);
    setExpandedVariantKey(form.expandedVariantKey);
    setAddonLinks(form.addonLinks);
    setFollowOnIds(form.followOnIds);
  }, []);

  const isChanged = openedKey !== null && openedKey !== serviceFormKey({
    name,
    description,
    recordTemplate,
    duration,
    buffer,
    price,
    deposit,
    paymentReq,
    holdFeeMode,
    holdFeePercent,
    colour,
    categoryId,
    advanceDays,
    noticeHours,
    cancelHours,
    sameDay,
    bookingInterval,
    bookingMinuteMarks,
    bookingStartTimes,
    initialBookingStartKey,
    practitionerIds,
    isActive,
    staffOnly,
    staffMay,
    locationType,
    meetingUrl,
    meetingInfo,
    urlError,
    processingDrafts,
    initialProcessingKey,
    processingFitDuration,
    initialDurationMinutes,
    customAvailEnabled,
    customSchedule,
    initialCustomKey,
    variantDrafts,
    expandedVariantKey,
    addonLinks,
    followOnIds,
  });

  return {
    name,
    setName,
    description,
    setDescription,
    recordTemplate,
    setRecordTemplate,
    duration,
    setDuration,
    buffer,
    setBuffer,
    price,
    setPrice,
    deposit,
    setDeposit,
    paymentReq,
    setPaymentReq,
    holdFeeMode,
    setHoldFeeMode,
    holdFeePercent,
    setHoldFeePercent,
    colour,
    setColour,
    categoryId,
    setCategoryId,
    advanceDays,
    setAdvanceDays,
    noticeHours,
    setNoticeHours,
    cancelHours,
    setCancelHours,
    sameDay,
    setSameDay,
    bookingInterval,
    setBookingInterval,
    bookingMinuteMarks,
    setBookingMinuteMarks,
    bookingStartTimes,
    setBookingStartTimes,
    initialBookingStartKey,
    setInitialBookingStartKey,
    practitionerIds,
    setPractitionerIds,
    isActive,
    setIsActive,
    staffOnly,
    setStaffOnly,
    staffMay,
    setStaffMay,
    locationType,
    setLocationType,
    meetingUrl,
    setMeetingUrl,
    meetingInfo,
    setMeetingInfo,
    urlError,
    setUrlError,
    processingDrafts,
    setProcessingDrafts,
    initialProcessingKey,
    setInitialProcessingKey,
    processingFitDuration,
    setProcessingFitDuration,
    initialDurationMinutes,
    setInitialDurationMinutes,
    customAvailEnabled,
    setCustomAvailEnabled,
    customSchedule,
    setCustomSchedule,
    initialCustomKey,
    setInitialCustomKey,
    variantDrafts,
    setVariantDrafts,
    expandedVariantKey,
    setExpandedVariantKey,
    addonLinks,
    setAddonLinks,
    followOnIds,
    setFollowOnIds,
    applyForm,
    handleDurationChange,
    isChanged,
  };
}
