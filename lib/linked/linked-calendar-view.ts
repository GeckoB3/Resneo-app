/**
 * Shared, pure mappers that turn a linked venue's redacted calendar feed into
 * the render-ready shapes the SHARED calendar grids consume — so the linked DAY
 * grid ({@link ../../components/linked/LinkedVenueCalendarGrid}) and the linked
 * WEEK grid ({@link ../../components/linked/LinkedVenueWeekGrid}) build their
 * columns identically and can't silently diverge (mirrors how the main calendar
 * and the linked grid already share `schedule-block-view.ts`).
 *
 * Grant gating lives in the calling components; these helpers just translate
 * whatever bookings/hours the API already redacted for our grant.
 */
import type { CalendarTimeBlock } from '@/components/calendar/CalendarDayGrid';
import { minutesToTime } from '@/components/calendar/grid-layout';
import { resolveColumnDayHours } from '@/lib/calendar/column-day-hours';
import { dedupeScheduleDTOs, toCalendarScheduleBlock } from '@/lib/calendar/schedule-block-view';
import {
  buildCalendarClosureOverlays,
  type LinkedClosureSource,
  type ScheduleClosureOverlay,
} from '@/lib/calendar/schedule-closures';
import { venueDayHours, type MinuteRange, type VenueDayHours } from '@/lib/calendar/venue-closures';
import { hasAnyWorkingHours, openRangesForDate } from '@/lib/linked/working-hours';
import type {
  CalendarGridBooking,
  CalendarGridWorkingHours,
} from '@/types/calendar-grid';
import type { CalendarScheduleBlock } from '@/types/schedule-blocks';
import type { LinkedBooking, LinkedPractitioner, LinkedVenueCalendar } from '@/types/linked-venues';
import { businessBesidePerson } from '@/lib/venue/member-label';

/** "HH:mm:ss" / "HH:mm" → "HH:mm" (empty string when absent). */
export function fmtTime(t: string | null | undefined): string {
  return (t ?? '').slice(0, 5);
}

/**
 * What to call a linked booking on screen.
 *
 * A link without the PII grant returns `guestName: null` for EVERY booking: the
 * web stopped falling through to the booking's own guest-name snapshot (§5.2),
 * so the client's name is hidden along with their contact details. That makes
 * this fallback the normal case on such a link, not a rare one, and the web
 * labels those cards with the service — which still tells staff what the slot is
 * for, where a bare "Booking" on every row would not.
 */
export function linkedBookingLabel(b: LinkedBooking): string {
  return b.guestName?.trim() || b.serviceName?.trim() || 'Booking';
}

/** Per-grant pill label mirroring the web `VenueCalendarBlock` header. */
export function linkedActionLabel(venue: LinkedVenueCalendar): string | null {
  if (venue.visibility === 'time_only') return 'Time blocks only';
  if (venue.action === 'none') return 'View only';
  if (venue.action === 'edit_existing') return 'Edit existing';
  return null; // create_edit_cancel — the "New booking" button conveys this
}

/**
 * Map a `full_details` linked booking to the shared appointment-bar shape. The
 * service label folds in the practitioner name (when known) the same way the
 * web does.
 */
export function linkedGridBooking(
  b: LinkedBooking,
  practitioners: LinkedPractitioner[],
  options: { practitionerInLabel?: boolean } = {},
): CalendarGridBooking {
  // On a per-calendar column the header already names the practitioner, so
  // the bar keeps the bare service; the merged per-venue grids still fold the
  // name in, since there the column is the venue.
  const pracName =
    options.practitionerInLabel === false
      ? undefined
      : practitioners.find((p) => p.id === b.practitionerId)?.name;
  return {
    id: b.id,
    guestName: linkedBookingLabel(b),
    serviceName: pracName
      ? `${b.serviceName ?? ''}${b.serviceName ? ' · ' : ''}${pracName}`
      : b.serviceName ?? '',
    startTime: fmtTime(b.bookingTime),
    endTime: fmtTime(b.bookingEndTime),
    status: b.status,
    client_arrived_at: b.clientArrivedAt ?? null,
    staff_attendance_confirmed_at: b.staffAttendanceConfirmedAt ?? null,
    guest_attendance_confirmed_at: b.guestAttendanceConfirmedAt ?? null,
    // What the booking is for, so the partner column can read the service's
    // processing gaps. The linked feed carries no snapshot: null means "derive
    // from the pattern in `services[]`" (see `lib/calendar/processing-gaps`).
    appointment_service_id: b.appointmentServiceId ?? null,
    service_item_id: b.serviceItemId ?? null,
    service_variant_id: b.serviceVariantId ?? null,
    processing_time_blocks: null,
    // A partner's visit draws one bar per service too (web #187): the group id
    // is what chips them "Visit 1/2" and colours them alike; a party's rows
    // carry a person label and are left as plain bars.
    group_booking_id: b.groupBookingId ?? null,
    linked_visit_id: b.linkedVisitId ?? null,
    person_label: b.personLabel ?? null,
  };
}

/** `time_only` → a grey, non-interactive "{venue} — busy" overlay block. */
export function linkedBusyBlock(b: LinkedBooking, venueName: string): CalendarTimeBlock {
  return {
    id: b.id,
    start: fmtTime(b.bookingTime),
    end: fmtTime(b.bookingEndTime) || fmtTime(b.bookingTime),
    label: `${venueName}: busy`,
    isEditable: false,
  };
}

/**
 * The linked venue's available hours for a date, unioned across its
 * practitioners' working-hours templates. Drives both the grid's visible window
 * and the "Closed" shading (web parity: per-linked-column closure derives from
 * the linked column's own working hours, not the viewing venue's).
 */
export function linkedOpenRanges(venue: LinkedVenueCalendar, date: string): MinuteRange[] {
  const all: MinuteRange[] = [];
  for (const p of venue.practitioners) all.push(...openRangesForDate(p.workingHours, date));
  return all;
}

/** True when any of the venue's practitioners publishes a working-hours template. */
export function linkedHasTemplate(venue: LinkedVenueCalendar): boolean {
  return venue.practitioners.some((p) => hasAnyWorkingHours(p.workingHours));
}

/**
 * Closed-shading state for a date: explicit open periods when the venue works
 * that day, fully closed when it has a template but no hours, and unknown (no
 * shading) when no template is available at all.
 */
export function linkedVenueDayHours(
  openRanges: MinuteRange[],
  hasTemplate: boolean,
): VenueDayHours {
  if (openRanges.length > 0) return { kind: 'open', periods: openRanges };
  return hasTemplate ? { kind: 'closed' } : { kind: 'unknown' };
}

/** What a linked column's closure stripes are drawn from on one date. */
export interface LinkedColumnClosureInputs {
  /** The column's venue window: the partner venue's resolved day, or the template's. */
  venueHours: VenueDayHours;
  /** The partner calendar's own bands (not working, leave); empty on the template fallback. */
  closureBlocks: ScheduleClosureOverlay[];
  /** The resolved working hours for the grid, or null to keep the template's. */
  workingHours: CalendarGridWorkingHours[] | null;
  /** Passed to `partitionClosureBands` as `linked`, which types the bands. */
  source: LinkedClosureSource;
}

/**
 * A linked column's closure inputs, resolved exactly as its owner's own diary
 * resolves them (web `buildLinkedColumnScheduleClosureBlocks`, spec §8.2
 * amended 2026-09-19): the partner venue's opening hours, closures and amended
 * hours give the venue window, and the partner calendar's schedule periods,
 * rota, days off, per-date hours and leave give its own bands. The grid then
 * partitions them as it does an own column, typed as the linked counterparts
 * so every stripe stays a wall.
 *
 * The same builders as an own column (`resolveColumnDayHours`,
 * `buildCalendarClosureOverlays`), so the partner's column reads here as it
 * does on the partner's own app diary.
 *
 * An older feed carries no `schedule` / `hours`, and the venue-level column
 * names no calendar: both fall back to the weekly template, every closed
 * minute a slate `linked_venue_closed`, as the web's fallback does.
 */
export function linkedColumnClosureInputs(
  venue: LinkedVenueCalendar,
  column: Pick<LinkedVenueColumn, 'practitionerId' | 'openRanges' | 'hasTemplate'>,
  date: string,
): LinkedColumnClosureInputs {
  const practitioner = column.practitionerId
    ? venue.practitioners.find((p) => p.id === column.practitionerId)
    : undefined;
  const schedule = practitioner?.schedule;
  const hours = venue.hours;
  if (practitioner && schedule && hours) {
    const venueDay = venueDayHours(hours.openingHours, date, hours.venueWideBlocks ?? []);
    const resolved = resolveColumnDayHours(schedule, date, venueDay);
    return {
      venueHours: resolved.venueHours,
      closureBlocks: buildCalendarClosureOverlays({
        calendarId: practitioner.id,
        dateStr: date,
        calendar: schedule,
        leavePeriods: hours.leavePeriods ?? [],
      }),
      workingHours: resolved.workingHours,
      source: 'resolved',
    };
  }
  return {
    venueHours: linkedVenueDayHours(column.openRanges, column.hasTemplate),
    closureBlocks: [],
    workingHours: null,
    source: 'template',
  };
}

/** A partner's break and hand-made block: drawn like an own column's, read-only, and a wall (web parity). */
export const LINKED_BREAK_BLOCK_TYPE = 'linked_break';
export const LINKED_MANUAL_BLOCK_TYPE = 'linked_manual';

const WEEKDAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/**
 * A linked column's breaks and the time its owner blocked by hand on `date`
 * (collective report, 3 Dec 2026: members could not see each other's breaks or
 * blocked time; web `buildLinkedCalendarBlocks`). Breaks come from the partner
 * calendar's own schedule, only on a day it works (`workingHours` is the
 * column's resolved hours, empty or null when it does not); blocks come from
 * the feed, which never carries their reason. Neither can be tapped, and both
 * stop a booking being placed over them (`occupying-blocks`: an unlisted type
 * occupies). A venue-level column (no calendar) gets none.
 */
export function linkedColumnTimeBlocks(
  venue: Pick<LinkedVenueCalendar, 'practitioners' | 'manualBlocks'>,
  practitionerId: string | null | undefined,
  date: string,
  workingHours: CalendarGridWorkingHours[] | null,
): CalendarTimeBlock[] {
  if (!practitionerId) return [];
  const out: CalendarTimeBlock[] = [];
  const practitioner = venue.practitioners.find((p) => p.id === practitionerId);
  const schedule = practitioner?.schedule as
    | { break_times?: { start: string; end: string }[] | null; break_times_by_day?: Record<string, { start: string; end: string }[]> | null }
    | undefined;
  if (schedule && practitioner?.isActive !== false && (workingHours?.length ?? 0) > 0) {
    const [y, m, d] = date.split('-').map(Number);
    const weekday = new Date(y!, m! - 1, d!).getDay();
    const byDay = schedule.break_times_by_day;
    const ranges =
      byDay && Object.keys(byDay).length > 0
        ? byDay[String(weekday)] ?? byDay[WEEKDAY_NAMES[weekday]!] ?? []
        : schedule.break_times ?? [];
    ranges.forEach((range, i) => {
      if (!range?.start || !range?.end || range.end <= range.start) return;
      out.push({
        id: `linked-break-${practitionerId}-${date}-${i}`,
        start: range.start,
        end: range.end,
        label: 'Break',
        isEditable: false,
        blockType: LINKED_BREAK_BLOCK_TYPE,
      });
    });
  }
  for (const b of venue.manualBlocks ?? []) {
    if (b.calendarId !== practitionerId || b.date !== date) continue;
    out.push({ id: `linked-block-${b.id}`, start: b.start, end: b.end, label: 'Blocked', isEditable: false, blockType: LINKED_MANUAL_BLOCK_TYPE });
  }
  return out;
}

/** Convert open minute-ranges into the grid's working-hours window. */
export function rangesToWorkingHours(openRanges: MinuteRange[]): CalendarGridWorkingHours[] {
  return openRanges.map((r) => ({ start: minutesToTime(r.start), end: minutesToTime(r.end) }));
}

/**
 * The venue's classes / ticketed events / resource bookings for a date as
 * read-only overlays (class instances deduped), via the same mapper the main
 * calendar uses. `time_only` never carries these.
 */
export function linkedScheduleBlocksForDate(
  venue: LinkedVenueCalendar,
  date: string,
): CalendarScheduleBlock[] {
  const dtos = (venue.scheduleBlocks ?? []).filter((b) => b.date === date);
  return dedupeScheduleDTOs(dtos).map(toCalendarScheduleBlock);
}

/**
 * The combined grid's column key for a linked calendar (web `linkedColumnKey`,
 * §8.2): `linked:<venueId>:<practitionerId>`. Without a practitioner it is the
 * venue-level key `linked:<venueId>`, which the wide-day filter prefs still
 * store per venue and which the grid keeps for bookings naming no calendar.
 */
export function linkedColumnKey(venueId: string, practitionerId?: string | null): string {
  return practitionerId ? `linked:${venueId}:${practitionerId}` : `linked:${venueId}`;
}

/** The venue (and calendar, when the key names one) behind a linked column key; null for any other id. */
export function parseLinkedColumnKey(
  key: string,
): { venueId: string; practitionerId: string | null } | null {
  if (!key.startsWith('linked:')) return null;
  const rest = key.slice('linked:'.length);
  const sep = rest.indexOf(':');
  if (sep === -1) return rest ? { venueId: rest, practitionerId: null } : null;
  const venueId = rest.slice(0, sep);
  const practitionerId = rest.slice(sep + 1);
  return venueId ? { venueId, practitionerId: practitionerId || null } : null;
}

/**
 * Whether a linked column joins the interactive grid (web
 * `linkedColumnUsesNativeGrid`, §8.2): a full-details link with an edit grant.
 * Its bars then carry the quick-action tray, hold-drag move and resize, and
 * open the full booking panel, exactly as an own column's do; every write goes
 * through the ordinary booking routes, which derive the owner venue from the
 * booking and apply the grant. A view-only full-details link and a time-only
 * link stay read only. The collective plays no part in this: it only decides
 * where a NEW booking is made.
 */
export function linkedColumnUsesNativeGrid(
  column: Pick<LinkedVenueCalendar, 'visibility' | 'action'>,
): boolean {
  return (
    column.visibility === 'full_details' &&
    (column.action === 'edit_existing' || column.action === 'create_edit_cancel')
  );
}

/**
 * Whether a tap on a linked booking opens the full booking panel (web
 * `linkedBookingUsesExpandedDetail`): any full-details link, the grant deciding
 * what the panel lets staff do. A time-only link keeps the small busy-block
 * sheet, since the detail route refuses it.
 */
export function linkedBookingUsesExpandedDetail(
  column: Pick<LinkedVenueCalendar, 'visibility'>,
): boolean {
  return column.visibility === 'full_details';
}

/**
 * The calendar id a PATCH names for a column (web
 * `resolveLinkedGridPractitionerIdForPatch`): a linked column's key carries the
 * partner's raw calendar id behind the `linked:<venueId>:` prefix; an own
 * column's id is already the calendar id. The venue-level column names no
 * calendar and never takes a reassign, so it resolves to itself.
 */
export function linkedColumnPractitionerIdForPatch(columnId: string): string {
  const parsed = parseLinkedColumnKey(columnId);
  return parsed?.practitionerId ?? columnId;
}

/** The web's refusal when a drag would take a booking to another venue's column. */
export const LINKED_MOVE_SAME_VENUE_ERROR = 'A booking can only be moved within the same business.';

/** The web's note when an empty slot is tapped on a linked column that may be edited but not booked. */
export function linkedCreateNotGrantedMessage(venueName: string): string {
  return `${venueName} hasn’t granted permission to create bookings on this calendar.`;
}

/** One column of a linked venue on the combined day grid. */
export interface LinkedVenueColumn {
  key: string;
  venue: LinkedVenueCalendar;
  /** Null for the venue-level column, which holds the bookings naming no listed calendar. */
  practitionerId: string | null;
  /** The header: the calendar's name (web parity), or the venue's on the venue-level column. */
  name: string;
  /** This calendar's open ranges for the date (the venue's union on the venue-level column). */
  openRanges: MinuteRange[];
  /** Whether a working-hours template exists at all, for the closed-versus-unknown shading. */
  hasTemplate: boolean;
  /** The date's bookings that belong to this column. */
  bookings: LinkedBooking[];
}

/**
 * A linked venue's columns for a date: one per calendar the partner shares,
 * named after the calendar, as the web diary draws them (`linkedColumns` in
 * `PractitionerCalendarView.tsx`: "Jenny", not "light2"). Each carries its own
 * weekly template, so its closed shading and the working-today filter answer
 * for that calendar rather than for the venue's union.
 *
 * An inactive calendar earns a column only for bookings it still holds. Bookings
 * that name no listed calendar (a scoped link, a legacy row, a feed without
 * calendar ids) keep a venue-level column so nothing the feed shares drops off
 * the grid, and a venue that lists no calendars keeps that column too.
 */
export function linkedVenueColumns(venue: LinkedVenueCalendar, date: string): LinkedVenueColumn[] {
  const known = new Set(venue.practitioners.map((p) => p.id));
  const byPractitioner = new Map<string, LinkedBooking[]>();
  const unassigned: LinkedBooking[] = [];
  for (const b of venue.bookings) {
    if (b.bookingDate !== date) continue;
    if (b.practitionerId && known.has(b.practitionerId)) {
      const list = byPractitioner.get(b.practitionerId) ?? [];
      list.push(b);
      byPractitioner.set(b.practitionerId, list);
    } else {
      unassigned.push(b);
    }
  }
  const out: LinkedVenueColumn[] = [];
  for (const p of venue.practitioners) {
    const bookings = byPractitioner.get(p.id) ?? [];
    if (p.isActive === false && bookings.length === 0) continue;
    out.push({
      key: linkedColumnKey(venue.venueId, p.id),
      venue,
      practitionerId: p.id,
      name: p.name,
      openRanges: openRangesForDate(p.workingHours, date),
      hasTemplate: hasAnyWorkingHours(p.workingHours),
      bookings,
    });
  }
  if (unassigned.length > 0 || out.length === 0) {
    out.push({
      key: linkedColumnKey(venue.venueId),
      venue,
      practitionerId: null,
      name: venue.venueName,
      openRanges: linkedOpenRanges(venue, date),
      hasTemplate: linkedHasTemplate(venue),
      bookings: unassigned,
    });
  }
  return out;
}

/**
 * The column's classes, events and resource bookings for the date (web
 * `linkedVenueScheduleBlocksForColumn`): the blocks on this calendar, or, on
 * the venue-level column, the ones naming no listed calendar.
 */
export function linkedScheduleBlocksForColumn(
  venue: LinkedVenueCalendar,
  column: Pick<LinkedVenueColumn, 'practitionerId'>,
  date: string,
): CalendarScheduleBlock[] {
  const known = new Set(venue.practitioners.map((p) => p.id));
  const dtos = (venue.scheduleBlocks ?? []).filter((b) => {
    if (b.date !== date) return false;
    const calendarId = b.calendar_id ?? null;
    return column.practitionerId
      ? calendarId === column.practitionerId
      : !(calendarId && known.has(calendarId));
  });
  return dedupeScheduleDTOs(dtos).map(toCalendarScheduleBlock);
}

/**
 * The calendars a partner shares that the grids draw: every active one, plus an
 * inactive one still holding a booking in the feed (the rule
 * `linkedVenueColumns` applies per day, here over the whole feed).
 */
export function linkedSharedCalendars(venue: LinkedVenueCalendar): LinkedPractitioner[] {
  const booked = new Set(venue.bookings.map((b) => b.practitionerId));
  return venue.practitioners.filter((p) => p.isActive !== false || booked.has(p.id));
}

/**
 * True when a calendar is named after its venue ("light 3" in "light 3", a
 * one-chair venue's usual default): a venue caption under that name would only
 * repeat it, so the headings and the combined grid's column caption leave it out.
 */
export function linkedNameRepeatsVenue(calendarName: string, venueName: string): boolean {
  return calendarName.trim().toLowerCase() === venueName.trim().toLowerCase();
}

/**
 * The venue as a caption under a calendar's name, unless it would only repeat the name. A member told
 * apart by its people reads "Aura Hair Studio" under "Jenny", not "Aura Hair Studio (Jenny)" (2026-11-22).
 */
function venueCaptionUnder(calendarName: string, venue: LinkedVenueCalendar): string | undefined {
  return linkedNameRepeatsVenue(calendarName, venue.venueName) ? undefined : businessBesidePerson(calendarName, venue.venueName);
}

/**
 * What heads a partner's merged week grid, which draws one 7-day grid for the
 * whole venue and so cannot be one column per calendar. A partner sharing a
 * single calendar is headed with that calendar's name ("Jenny", not "light2",
 * as its day column is), with the venue as the caption; one sharing several
 * keeps the venue's name and lists the calendars, since every bar of theirs is
 * in the one grid.
 */
export function linkedWeekHeading(venue: LinkedVenueCalendar): {
  title: string;
  caption?: string;
} {
  const calendars = linkedSharedCalendars(venue);
  const [only] = calendars;
  if (only && calendars.length === 1) {
    return { title: only.name, caption: venueCaptionUnder(only.name, venue) };
  }
  if (calendars.length === 0) return { title: venue.venueName };
  return { title: venue.venueName, caption: calendars.map((c) => c.name).join(', ') };
}

/**
 * A partner's calendars as switcher chips: one per shared calendar, as for our
 * own calendars (web parity: the diary lists linked columns per calendar, not
 * per venue), or one for the whole venue when the partner lists none. A
 * calendar named like an own calendar or another partner's ("Jenny" at two
 * salons) carries its venue so the two chips read apart, as the combined page's
 * team list does.
 */
export interface LinkedSwitcherEntry {
  /** `linked:<venueId>:<practitionerId>`, or the venue-level key for a partner that lists no calendars. */
  key: string;
  venue: LinkedVenueCalendar;
  /** Null for the whole-venue entry. */
  practitionerId: string | null;
  label: string;
}

export function linkedSwitcherEntries(
  venues: readonly LinkedVenueCalendar[],
  ownCalendarNames: readonly string[],
): LinkedSwitcherEntry[] {
  type RawEntry = Omit<LinkedSwitcherEntry, 'label'> & { name: string };
  const raw = venues.flatMap((venue): RawEntry[] => {
    const calendars = linkedSharedCalendars(venue);
    if (calendars.length === 0) {
      return [
        { key: linkedColumnKey(venue.venueId), venue, practitionerId: null, name: venue.venueName },
      ];
    }
    return calendars.map((p) => ({
      key: linkedColumnKey(venue.venueId, p.id),
      venue,
      practitionerId: p.id,
      name: p.name,
    }));
  });
  const norm = (name: string) => name.trim().toLowerCase();
  const counts = new Map<string, number>();
  for (const name of [...ownCalendarNames, ...raw.map((e) => e.name)]) {
    counts.set(norm(name), (counts.get(norm(name)) ?? 0) + 1);
  }
  return raw.map(({ name, ...entry }) => ({
    ...entry,
    label:
      entry.practitionerId &&
      (counts.get(norm(name)) ?? 0) > 1 &&
      !linkedNameRepeatsVenue(name, entry.venue.venueName)
        ? `${name} · ${entry.venue.venueName}`
        : name,
  }));
}

/** The entry's bookings on a date, for its chip's count. */
export function linkedSwitcherEntryCount(entry: LinkedSwitcherEntry, date: string): number {
  return entry.venue.bookings.filter(
    (b) =>
      b.bookingDate === date &&
      (entry.practitionerId === null || b.practitionerId === entry.practitionerId),
  ).length;
}

/**
 * The partner's feed narrowed to one calendar: that practitioner, its bookings
 * and its class/event blocks only, so the single-venue grids draw the calendar
 * alone (one column, no header, the card naming it) when a switcher chip picks
 * it. The venue's grant, services and name are untouched.
 */
export function narrowLinkedVenueToCalendar(
  venue: LinkedVenueCalendar,
  practitionerId: string,
): LinkedVenueCalendar {
  return {
    ...venue,
    practitioners: venue.practitioners.filter((p) => p.id === practitionerId),
    bookings: venue.bookings.filter((b) => b.practitionerId === practitionerId),
    scheduleBlocks: (venue.scheduleBlocks ?? []).filter(
      (b) => (b.calendar_id ?? null) === practitionerId,
    ),
  };
}

/**
 * What heads a partner's own day view, above its columns for the date. With a
 * single calendar column the grid draws no column header (the own
 * single-calendar view has none), so the card names the calendar, the venue
 * under it; with several columns, or only the venue-level one, the columns
 * carry the names and the card names the venue.
 */
export function linkedDayHeading(
  venue: LinkedVenueCalendar,
  columns: readonly Pick<LinkedVenueColumn, 'practitionerId' | 'name'>[],
): { title: string; caption?: string } {
  const [only] = columns;
  if (only && columns.length === 1 && only.practitionerId) {
    return { title: only.name, caption: venueCaptionUnder(only.name, venue) };
  }
  return { title: venue.venueName };
}
