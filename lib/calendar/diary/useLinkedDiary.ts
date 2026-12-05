/**
 * The diary's linked venues (codebase health plan 5.5.1): the cross-venue calendars a link shares,
 * the collective this venue books through, the partner calendar the switcher picked, and the two
 * effects that keep a persisted pick in step with the live feed. Moved verbatim from
 * `app/(app)/(tabs)/index.tsx`, its hooks in the order they ran there.
 */
import { useCallback, useEffect, useMemo } from 'react';

import {
  collectiveBookingParams,
  collectiveBookingTargetFor,
} from '@/lib/linked/collective-booking-target';
import { linkedSharedCalendars, narrowLinkedVenueToCalendar } from '@/lib/linked/linked-calendar-view';
import { useLinkedCalendar } from '@/lib/queries/useLinkedCalendar';
import { useStaffCollective } from '@/lib/queries/useStaffCollective';
import { linkedVenuesForDiary } from '@/lib/roles/roles';
import type { Scope } from '@/lib/calendar/diary-screen';
import { getMonthRangeFromDate, type DateRange } from '@/lib/dates/venue-dates';
import { useLinkedVenueContext } from '@/providers/LinkedVenueProvider';
import type { useVenueContext } from '@/providers/VenueProvider';
import type { useDiaryScope } from '@/providers/ViewerAccessProvider';
import type { LinkedVenueCalendar } from '@/types/linked-venues';

export interface LinkedDiaryInput {
  scope: Scope;
  /** The day the diary is on ("YYYY-MM-DD"). */
  anchor: string;
  /** The calendar week holding the anchor. */
  week: { from: string; to: string };
  diary: ReturnType<typeof useDiaryScope>;
  venue: ReturnType<typeof useVenueContext>['venue'];
}

export function useLinkedDiary({ scope, anchor, week, diary, venue }: LinkedDiaryInput) {
  // ---- Linked venues (cross-venue calendars) ----
  // Any accepted link that shares calendar visibility surfaces as a chip in the
  // switcher row; picking one sets ownerVenueId and renders that venue's day via
  // LinkedVenueCalendarGrid (grant-gated). ownerVenueId persists across launches.
  const { ownerVenueId, ownerPractitionerId, setOwnerVenueId, clearOwnerVenue, reconcileOwnerVenue } =
    useLinkedVenueContext();
  // Linked calendars need the range the visible scope actually draws: the week in
  // week scope, the whole month in month scope — the month grid's "+N linked"
  // chip counts from this feed, and fetching only the anchor day left it reading
  // zero on every other date (device test, 2026-09-12) — else the anchor day.
  const linkedRange = useMemo<DateRange>(
    () =>
      scope === 'week'
        ? { from: week.from, to: week.to }
        : scope === 'month'
          ? getMonthRangeFromDate(anchor)
          : { from: anchor, to: anchor },
    [scope, anchor, week],
  );
  const linkedQuery = useLinkedCalendar(linkedRange);
  // View only (§5.11): every link reads as a view-only link; untouched for everyone else.
  const linkedVenues = useMemo<LinkedVenueCalendar[]>(
    () => linkedVenuesForDiary(linkedQuery.data?.venues ?? [], diary),
    [linkedQuery.data?.venues, diary],
  );
  // The live venue collective this venue books for as one business (web
  // 2026-09-04): New, Walk-in and a slot on any of its calendars open the
  // booking form over the collective. Only a venue with linked calendars can
  // be a member, so the lookup waits for the linked feed to name one.
  const staffCollectiveQuery = useStaffCollective({ enabled: linkedVenues.length > 0 });
  const staffCollective =
    linkedVenues.length > 0 ? (staffCollectiveQuery.data?.collective ?? null) : null;
  // False until the collective lookup has answered either way (web parity). A
  // partner's own "New booking" button waits for it: shown and then taken away
  // is worse than shown a moment late.
  const staffCollectiveResolved =
    linkedVenues.length === 0 || staffCollectiveQuery.isSuccess || staffCollectiveQuery.isError;
  /**
   * Route params that send a new booking on one of OUR columns to the
   * collective: the own venue as the column's venue, and the tapped calendar
   * when there is one. Empty when the venue books for itself, so the wizard's
   * own-venue path is untouched.
   */
  const collectiveParamsFor = useCallback(
    (calendarId: string | null) =>
      collectiveBookingParams(collectiveBookingTargetFor(staffCollective, venue?.id, calendarId)),
    [staffCollective, venue?.id],
  );
  const isLinkedActive = !!ownerVenueId;
  const activeLinkedVenue = useMemo(
    () => (ownerVenueId ? linkedVenues.find((v) => v.venueId === ownerVenueId) ?? null : null),
    [ownerVenueId, linkedVenues],
  );
  /**
   * The partner's calendar the switcher picked (web parity: one chip per
   * linked calendar, as for our own), or null for the whole venue: a partner
   * that lists no calendars, or a pick the feed no longer names, which the
   * reconcile effect below re-points.
   */
  const activeLinkedCalendarId = useMemo(
    () =>
      ownerPractitionerId &&
      activeLinkedVenue?.practitioners.some((p) => p.id === ownerPractitionerId)
        ? ownerPractitionerId
        : null,
    [ownerPractitionerId, activeLinkedVenue],
  );
  /** The feed the linked grids draw: the picked calendar alone, or the whole venue. */
  const activeLinkedView = useMemo(
    () =>
      activeLinkedVenue && activeLinkedCalendarId
        ? narrowLinkedVenueToCalendar(activeLinkedVenue, activeLinkedCalendarId)
        : activeLinkedVenue,
    [activeLinkedVenue, activeLinkedCalendarId],
  );
  /**
   * The live collective the active linked venue books through with us, or null
   * when it books for itself. A partner inside the collective is one business
   * with us on the diary: its grid loses its own "New booking" header button
   * and the tab's Plus button (New and Walk-in over the collective) takes its
   * place, as the web's toolbar does for a partner column inside the
   * collective. A partner outside it keeps its button and the per-venue form.
   */
  const activeLinkedCollective = useMemo(
    () => collectiveBookingTargetFor(staffCollective, activeLinkedVenue?.venueId),
    [staffCollective, activeLinkedVenue?.venueId],
  );
  // The partner's header button: only once the lookup has answered, and only
  // for a partner that books for itself.
  const linkedCreateButton = staffCollectiveResolved && !activeLinkedCollective;

  // Validate a persisted linked selection against the live feed: if a link was
  // revoked/suspended/deleted while the app was closed, the venue drops out of
  // the linked-calendar response and we clear the stale context (falling back to
  // the primary venue) rather than querying a venue we can no longer see. The
  // feed lists every accessible linked venue regardless of bookings, so a quiet
  // day is not mistaken for a lost link. `reconcileOwnerVenue` re-keys on
  // `ownerVenueId`, so this also runs once hydration restores the saved id.
  useEffect(() => {
    if (!linkedQuery.isSuccess) return;
    reconcileOwnerVenue(linkedVenues.map((v) => v.venueId));
  }, [linkedQuery.isSuccess, linkedVenues, reconcileOwnerVenue]);
  // The picked calendar, likewise: a partner that shares calendars is viewed
  // one at a time (its first when none is picked, or the pick is gone), a
  // partner that lists none as a whole.
  useEffect(() => {
    if (!linkedQuery.isSuccess || !activeLinkedVenue) return;
    const shared = linkedSharedCalendars(activeLinkedVenue);
    const valid = shared.some((p) => p.id === ownerPractitionerId);
    if (shared.length > 0 && !valid) {
      setOwnerVenueId(activeLinkedVenue.venueId, activeLinkedVenue.venueName, shared[0]?.id ?? null);
    } else if (shared.length === 0 && ownerPractitionerId) {
      setOwnerVenueId(activeLinkedVenue.venueId, activeLinkedVenue.venueName, null);
    }
  }, [linkedQuery.isSuccess, activeLinkedVenue, ownerPractitionerId, setOwnerVenueId]);

  return {
    ownerVenueId,
    setOwnerVenueId,
    clearOwnerVenue,
    linkedQuery,
    linkedVenues,
    staffCollective,
    collectiveParamsFor,
    isLinkedActive,
    activeLinkedVenue,
    activeLinkedCalendarId,
    activeLinkedView,
    activeLinkedCollective,
    linkedCreateButton,
  };
}
