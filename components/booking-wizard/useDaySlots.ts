import { useEffect, useMemo, useState } from 'react';

import { filterSlotsForGroup, type GroupBusyInterval } from '@/lib/booking/group-slot-availability';
import type { ServiceChainSegmentParam } from '@/lib/booking/service-chain';
import type { DayTimes } from '@/lib/booking/tapped-time';
import { getDateTimeFormat } from '@/lib/dates/formatters';
import {
  useAnyPractitionerAvailability,
  useAppointmentAvailability,
} from '@/lib/queries/useAppointmentAvailability';
import { useChainAvailability } from '@/lib/queries/useChainAvailability';
import type { AppointmentSlot } from '@/types/appointment-availability';
import { ANY_AVAILABLE_PRACTITIONER_ID } from '@/types/appointment-catalog';

/** What a day's times are asked for: the service or visit, who with, and the rules in force. */
export type DayTimesRequest = {
  /**
   * How the booking is being taken. `phone` holds the times to the guest's date rules, as the save
   * is (web QA 2026-11-08 SCH-F15); the server says why when a rule rules the date out.
   */
  source?: 'phone' | 'walk-in' | null;
  date: string;
  serviceId: string;
  /** Real practitioner id, or ANY_AVAILABLE_PRACTITIONER_ID for pooled slots. */
  practitionerId: string;
  /** Real ids backing an "any available" row. */
  candidatePractitionerIds?: string[];
  variantId?: string | null;
  addonIds?: string[];
  ownerVenueId?: string | null;
  /** Staff duration override (minutes) chosen at the service/variant step, or
   *  null for the service default. Scopes the availability query. */
  durationMinutes: number | null;
  /** Venue id — needed for the waitlist-join fallback and the chain route. */
  venueId: string;
  /**
   * A multi-service visit (web 2026-09-02): two to four services in visit
   * order. When set, the day's starts come from the public chain route — only
   * those where the WHOLE visit fits with one person — labelled with the first
   * service and carrying the span as `duration_minutes`. The single-service
   * inputs above still name the first service for the waitlist and matching.
   */
  chain?: ServiceChainSegmentParam[] | null;
  /** Venue IANA timezone, for the same-day cutoff and the "Start Now" date. */
  timeZone?: string;
  /** Minimum lead time (hours) — same-day slots earlier than now + this are hidden. */
  minBookingNoticeHours?: number;
  /** When false, today is not bookable: same-day slots are all hidden. */
  allowSameDayBooking?: boolean;
  /**
   * Time already claimed by OTHER attendees of the same group booking.
   *
   * The group's people are not created until the whole group is submitted, so
   * the availability endpoint cannot know about them and happily offers the
   * same slot to every attendee. Filtering here is the only place that can stop
   * two of them being booked onto one practitioner at one time.
   */
  groupBusy?: GroupBusyInterval[];
  /** Duration being booked now, for the overlap maths against `groupBusy`. */
  groupDurationMinutes?: number;
};

/** First 5 chars (HH:mm) — pooled "any available" rows may repeat a clock time. */
function slotStartKey(startTime: string): string {
  return startTime.trim().slice(0, 5);
}

/**
 * One button per clock time: pooled "any available" availability can list the
 * same time under several practitioners, so collapse to the first practitioner
 * per start time (the create still targets the kept slot's real practitioner).
 */
export function dedupeSlotsByStartTime(slots: AppointmentSlot[]): AppointmentSlot[] {
  const seen = new Set<string>();
  const out: AppointmentSlot[] = [];
  for (const slot of slots) {
    const key = slotStartKey(slot.start_time);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(slot);
  }
  return out;
}

/** Current local time (HH:mm) in the venue timezone. */
export function venueLocalTime(timeZone: string): string {
  return getDateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

/** Today's calendar date (YYYY-MM-DD) in the venue timezone. */
export function venueTodayDate(timeZone: string): string {
  return getDateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Parse HH:mm[:ss] to minutes since midnight (0 on malformed input). */
function startMinutes(startTime: string): number {
  const [h, m] = startTime.slice(0, 5).split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/**
 * A day's bookable times, and what the list leaves out: shared by the time step and by the check on
 * a time already known (a tapped slot), so the two can never disagree.
 */
export function useDaySlots({
  date,
  serviceId,
  practitionerId,
  candidatePractitionerIds,
  variantId,
  addonIds,
  ownerVenueId,
  durationMinutes,
  venueId,
  timeZone = 'Europe/London',
  minBookingNoticeHours = 1,
  allowSameDayBooking = true,
  groupBusy,
  groupDurationMinutes = 0,
  chain = null,
  source = null,
}: DayTimesRequest) {
  const isAnyAvailable = practitionerId === ANY_AVAILABLE_PRACTITIONER_ID;
  const isChain = (chain?.length ?? 0) >= 2;

  const singleQuery = useAppointmentAvailability({
    date,
    serviceId,
    practitionerId,
    ownerVenueId,
    variantId,
    addonIds,
    durationMinutes,
    source,
    enabled: !isAnyAvailable && !isChain,
  });
  const pooledQuery = useAnyPractitionerAvailability({
    date,
    serviceId,
    practitionerIds: candidatePractitionerIds ?? [],
    ownerVenueId,
    variantId,
    addonIds,
    durationMinutes,
    source,
    enabled: isAnyAvailable && !isChain,
  });
  // The chain route pools server-side for "any available" (only the people who
  // offer every service), so one request covers both practitioner modes.
  const chainQuery = useChainAvailability({
    venueId,
    date,
    practitionerId,
    chain: chain ?? [],
    source,
    enabled: isChain,
  });

  const singleSlots = useMemo(() => {
    if (!singleQuery.data) {
      return [];
    }
    const matchingPractitioner = singleQuery.data.practitioners.find(
      (practitioner) => practitioner.id === practitionerId,
    );
    const practitionerSlots = matchingPractitioner?.slots ?? [];
    // When service_id is absent (unified_scheduling) every slot belongs to this
    // service — the practitioner match above is the correct scoping mechanism.
    return practitionerSlots.filter(
      (slot) => !slot.service_id || slot.service_id === serviceId,
    );
  }, [singleQuery.data, practitionerId, serviceId]);

  // For pooled "any available" rows, collapse to one button per clock time so
  // the same time under multiple practitioners doesn't show twice.
  const slots = useMemo(() => {
    if (isChain) return isAnyAvailable ? dedupeSlotsByStartTime(chainQuery.slots) : chainQuery.slots;
    return isAnyAvailable ? dedupeSlotsByStartTime(pooledQuery.slots) : singleSlots;
  }, [isChain, isAnyAvailable, chainQuery.slots, pooledQuery.slots, singleSlots]);

  // Same-day cutoff (web parity): the staff availability endpoint deliberately
  // returns past slots (skipPastSlotFilter), so we hide today's slots that are
  // in the past or inside the minimum-notice window here. Future dates show all.
  // "Now" must advance on a timer so the same-day cutoff keeps hiding slots as
  // time passes — and so we never read the clock impurely during render. The
  // lazy initializer seeds a correct first paint; the interval keeps it fresh.
  const [now, setNow] = useState(() => ({
    date: venueTodayDate(timeZone),
    minutes: startMinutes(venueLocalTime(timeZone)),
  }));
  useEffect(() => {
    const tick = () =>
      setNow({ date: venueTodayDate(timeZone), minutes: startMinutes(venueLocalTime(timeZone)) });
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [timeZone]);

  const isToday = date === now.date;
  const noticeMinutes = Math.max(0, minBookingNoticeHours) * 60;
  const visibleSlots = useMemo(() => {
    let out = slots;
    if (isToday) {
      if (!allowSameDayBooking) return [];
      const cutoff = now.minutes + noticeMinutes;
      out = out.filter((slot) => startMinutes(slot.start_time) >= cutoff);
    }
    // Times another attendee of this group already holds with the same
    // practitioner. The server cannot exclude these: those bookings do not exist
    // until the whole group is submitted.
    return groupBusy?.length ? filterSlotsForGroup(out, groupDurationMinutes, groupBusy) : out;
  }, [
    slots,
    isToday,
    allowSameDayBooking,
    now.minutes,
    noticeMinutes,
    groupBusy,
    groupDurationMinutes,
  ]);

  /**
   * Today's free times sooner than the notice the service asks for (or today altogether, when it is
   * not booked for the same day). Clients are not offered them; staff may still book one (AD-7).
   */
  const shortNoticeSlots = useMemo(
    () =>
      isToday
        ? slots.filter((slot) => startMinutes(slot.start_time) >= now.minutes && !visibleSlots.includes(slot))
        : [],
    [isToday, slots, now.minutes, visibleSlots],
  );

  const isLoading = isChain
    ? chainQuery.isLoading
    : isAnyAvailable
      ? pooledQuery.isLoading
      : singleQuery.isLoading;
  const isFetching = isChain
    ? chainQuery.isFetching
    : isAnyAvailable
      ? pooledQuery.isFetching
      : singleQuery.isFetching;
  /** No connection, so the day has not been asked about: an empty list would read as a full day. */
  const isWaiting = isChain
    ? chainQuery.isPaused && !chainQuery.data
    : isAnyAvailable
      ? pooledQuery.isPaused
      : singleQuery.isPaused && !singleQuery.data;
  const isError = isChain ? chainQuery.isError : isAnyAvailable ? pooledQuery.isError : singleQuery.isError;
  const errorValue = isChain ? chainQuery.error : isAnyAvailable ? pooledQuery.error : singleQuery.error;
  /** The server's reason a booking rule rules this date out (SCH-F15), else null. */
  const unavailableReason =
    (isChain
      ? chainQuery.data?.unavailable_reason
      : isAnyAvailable
        ? pooledQuery.unavailableReason
        : singleQuery.data?.unavailable_reason) ?? null;
  const retry = isChain
    ? () => void chainQuery.refetch()
    : isAnyAvailable
      ? pooledQuery.refetch
      : () => void singleQuery.refetch();
  // Partial pooled failure — only the client-side "Any available" fan-out can be
  // partial; a single lookup and the server-pooled chain are all-or-nothing and
  // report through `isError`.
  const unavailableCount = isAnyAvailable && !isChain ? pooledQuery.unavailableCount : 0;

  const day: DayTimes = {
    slots,
    visibleSlots,
    isToday,
    nowMinutes: now.minutes,
    noticeHours: Math.max(0, minBookingNoticeHours),
    allowSameDay: allowSameDayBooking,
    unavailableReason,
  };

  return {
    isAnyAvailable,
    visibleSlots,
    shortNoticeSlots,
    day,
    /** The day has been answered at least once: a "not free" said from here is the server's. */
    isLoaded: isChain ? Boolean(chainQuery.data) : isAnyAvailable ? !isLoading && !isWaiting : Boolean(singleQuery.data),
    isLoading,
    isWaiting,
    isFetching,
    isError,
    errorValue,
    unavailableReason,
    unavailableCount,
    retry,
  };
}
