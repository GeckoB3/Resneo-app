import type { CalendarTimeBlock } from '@/components/calendar/CalendarDayGrid';
import type { VenueDayHours } from '@/lib/calendar/venue-closures';
import type { ProcessingPatternLookup } from '@/lib/calendar/processing-gaps';
import type { LinkedClosureSource } from '@/lib/calendar/schedule-closures';
import type {
  CalendarGridBooking,
  CalendarGridSession,
  CalendarGridWorkingHours,
} from '@/types/calendar-grid';
import type { CalendarScheduleBlock } from '@/types/schedule-blocks';

/** One calendar's day data (a practitioner, or a linked venue), as assembled by the calendar screen. */
export type AllCalendarColumn = {
  calendarId: string;
  calendarName: string;
  /**
   * A second header line under the name: a linked calendar's venue, since a
   * linked column is named after the calendar (web parity: "Jenny", with the
   * venue alongside), not after the venue.
   */
  caption?: string;
  workingHours: CalendarGridWorkingHours[];
  bookings: CalendarGridBooking[];
  sessions: CalendarGridSession[];
  timeBlocks: CalendarTimeBlock[];
  /** Class/event/resource blocks (schedule feed) for this column's date. */
  scheduleBlocks: CalendarScheduleBlock[];
  /**
   * This column's own open/closed hours for the date. A linked venue's hours
   * differ from the host venue's, so closed-shading is resolved per column;
   * falls back to the grid-level `venueHours` prop when omitted (own columns).
   */
  venueHours?: VenueDayHours;
  /**
   * A linked venue's column (cross-venue): drawn like an own column (the owner
   * wants linked calendars to look the same, 2026-09-06) and read only unless
   * `editable`. Mark it with `badge`, not a colour.
   */
  linked?: boolean;
  /**
   * Where a linked column's closed minutes come from (`linkedColumnClosureInputs`):
   * `'resolved'` draws each cause as its own-column twin, `'template'` (the
   * default, an older feed) as the slate `linked_venue_closed`. Every one of
   * them is a wall. Ignored on an own column.
   */
  linkedClosures?: LinkedClosureSource;
  /**
   * This linked column joins the interactive grid (web
   * `linkedColumnUsesNativeGrid`: the link shares full details and grants
   * edits): its bars carry the quick-action tray, hold-drag move and resize,
   * exactly like an own column's. Ignored on an own column, which always is.
   */
  editable?: boolean;
  /**
   * Someone else's own column, seen by a View only or Hidden person (roles plan §5.11): drawn as
   * always, but its bars are static and only open (no quick actions, hold-drag or resize), as on a
   * read-only linked column. Pair it with `acceptsDrops: false`. Defaults to false.
   */
  readOnly?: boolean;
  /**
   * The venue whose columns a bar of this column may be dragged onto (a
   * partner's venue id): a booking never changes venue. Own columns need none;
   * a linked column without one accepts no cross-column move at all.
   */
  moveGroup?: string;
  /**
   * False for a column that takes nothing new: a paused calendar, drawn only
   * so the bookings already on it are not missed (R44-3). A bar dropped on it
   * glides home and is reported through `onDragColumnReject`; its own bars
   * still open, and still move to another column. An empty-slot tap is still
   * reported, so the screen can say why nothing opens. Defaults to true.
   */
  acceptsDrops?: boolean;
  /**
   * A small pill next to the header name: the combined grid marks a linked
   * calendar "Linked" (a partner's own view leaves that to its card header)
   * and a paused own calendar "Paused".
   */
  badge?: string;
  /** An explicit header / column tint. Nothing implies one; linked columns stay neutral. */
  accent?: string;
  /**
   * This column's own processing-pattern lookup (a linked venue's services);
   * own columns fall back to the grid-level `processingPatternFor`.
   */
  processingPatternFor?: ProcessingPatternLookup | null;
};
