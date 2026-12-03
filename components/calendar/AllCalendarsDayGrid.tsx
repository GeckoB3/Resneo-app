/**
 * AllCalendarsDayGrid
 *
 * Reception-parity multi-calendar day view: one column per practitioner for a
 * single date, sharing a sticky left time-gutter and a single now-line. The
 * columns scroll horizontally; the gutter and grid lines stay put.
 *
 * Own-venue blocks support hold-drag MOVE (vertical) + RESIZE (bottom edge), and
 * a move may travel horizontally onto ANOTHER own column to reassign the booking
 * there (cross-column). All reuse DraggableAppointmentBlock — the same proven
 * gesture config (hold-to-arm + failOffsetX) the single-calendar grid uses, so a
 * plain vertical swipe still scrolls the grid and a horizontal swipe still pages
 * the columns. A linked-venue column marked `editable` (web
 * `linkedColumnUsesNativeGrid`: a full-details link with an edit grant) gets the
 * same bars, tray actions, move and resize; its cross-column moves keep to that
 * partner's own calendars, since a booking never changes venue
 * (`lib/calendar/column-move-groups`). Other linked columns stay READ-ONLY.
 * Tapping a block opens its detail; tapping an empty slot starts a new booking.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  runOnJS,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { AppointmentBlock } from '@/components/calendar/AppointmentBlock';
import {
  CONFLICT_IGNORED_STATUSES,
  MOVABLE_STATUSES,
  type BusyRange,
  type CalendarTimeBlock,
} from '@/components/calendar/CalendarDayGrid';
import { DraggableAppointmentBlock } from '@/components/calendar/DraggableAppointmentBlock';
import {
  columnMoveRanges,
  columnsRefusingDrops,
  type ColumnMoveRange,
} from '@/lib/calendar/column-move-groups';
import {
  hostRegionsAroundNested,
  layoutOverlapClusters,
  type BookingClusterLayout,
  type MinuteRange,
} from '@/lib/calendar/booking-cluster-layout';
import {
  bookingProcessingBlocks,
  clusterPaintRegions,
  clusterProcessingGaps,
  occupiedRangesMinusGaps,
  processingGapRanges,
  type ProcessingPatternLookup,
} from '@/lib/calendar/processing-gaps';
import {
  COMPACT_MIN_BLOCK_HEIGHT,
  computeBlockHeights,
  computeColumnMinWidth,
  computeCompactPxPerMinute,
  computeFillColumnWidth,
  computeGridBounds,
  computeRangeHeights,
  hourLabel,
  MIN_BLOCK_HEIGHT,
  subHourLabel,
  subHourLabelMinutes,
  minutesToTime,
  PX_PER_MINUTE,
  TAP_SNAP_MINUTES,
  TIME_GUTTER_WIDTH,
  timeToMinutes,
  type GridWindowOverride,
  type LaneInput,
} from '@/components/calendar/grid-layout';
import { Badge } from '@/components/ui/Badge';
import { FixedTextScale, Text } from '@/components/ui/Text';

import { arrivalToggleTargets, statusChangeTargets } from '@/lib/calendar/bar-actions';
import {
  siblingVisitKey,
  visitChipLabel,
  visitSiblingIndex,
  visitTouchingEdges,
  type VisitPosition,
} from '@/lib/calendar/visit-siblings';
import {
  clusterCalendarBookings,
  type CalendarBookingCluster,
} from '@/lib/calendar/cluster-bookings';
import { isNonWorkingBlock, isOccupyingBlock, narrowWorkingRanges } from '@/lib/calendar/occupying-blocks';
import { closureBandLook, manualBlockLook } from '@/components/calendar/closure-band';
import { IconButton } from '@/components/ui/IconButton';
import { columnHoursLabel } from '@/lib/calendar/column-hours-label';
import { ColumnHours } from '@/components/calendar/ColumnHours';
import {
  clampClosureBlocksToWindow,
  isScheduleClosureBlockType,
  partitionClosureBands,
  type LinkedClosureSource,
} from '@/lib/calendar/schedule-closures';
import { venueClosedRanges, type VenueDayHours } from '@/lib/calendar/venue-closures';
import type { ComplianceBookingFlag } from '@/lib/queries/useCompliance';
import { hexToRgba } from '@/lib/color';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type {
  CalendarGridBooking,
  CalendarGridSession,
  CalendarGridWorkingHours,
} from '@/types/calendar-grid';
import type { CalendarScheduleBlock } from '@/types/schedule-blocks';

const DEFAULT_DURATION_MINUTES = 30;
const COLUMN_GAP = spacing.xs;
/** Distance (px) from a horizontal edge that arms auto-scroll during a cross-column drag. */
const SCROLL_EDGE = 56;
/** Pixels scrolled per frame while the dragging finger sits in the edge zone. */
const SCROLL_SPEED = 9;
const PADDING_TOP = spacing.sm;
/** Bottom gutter reserved by the compact fit so the day ends just above the fold. */
const COMPACT_BOTTOM_GUTTER = 16;
const SESSION_ACCENT = '#6366F1';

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

type PositionedBooking = {
  /** One visit — see `clusterCalendarBookings`. */
  cluster: CalendarBookingCluster;
  top: number;
  height: number;
  laneIndex: number;
  laneCount: number;
  /** True duration (end − start) in minutes — feeds the resize gesture. */
  durationMinutes: number;
  timeLabel: string;
  /** One service of a visit (web #187): chip, seams with its siblings, the visit's colour. */
  visitChip: string | null;
  spineTop: boolean;
  spineBottom: boolean;
  paletteStatus: string | null;
  /** Rows the drag's conflict check ignores: the bar's own, plus its visit's siblings here. */
  conflictIds: string[];
  /**
   * Set when this bar rides inside another bar's processing gap (web #177):
   * drawn above its host in the host's lane, `nestDepth` levels down a chain.
   */
  nestedInKey?: string;
  nestDepth?: number;
  /** The lozenges the bar paints (web #185), as px bands from its own top. */
  pieces: { top: number; height: number }[];
  /** A visit's later services, each labelled on its own block of service time. */
  segments: { top: number; height: number; serviceName: string; timeLabel: string }[];
  /** The bookable parts of the holes, with the wall-clock minutes they span. */
  freeTaps: { top: number; height: number; startMinute: number; endMinute: number }[];
  /** The turnover band under the bar (px from its top), or null without a buffer. */
  bufferBand: { top: number; height: number } | null;
  /**
   * When nested bars or the bar's own holes cover parts of this bar, the px
   * region (from its own top) its text and buttons keep to.
   */
  contentInset?: { top: number; height: number };
};

type AllCalendarsDayGridProps = {
  calendars: AllCalendarColumn[];
  /** Venue open/closed state for the date (same across columns) → "Closed" shading. */
  venueHours?: VenueDayHours;
  /**
   * The clock button in the top-left corner, where the column-header row meets
   * the time column (web: the toolbar's "Amend hours"). Opens the amend-hours
   * chooser; the host decides what it offers. Omitted on a partner's grid.
   */
  onAmendHours?: () => void;
  /**
   * Extra minute ranges the day must span whatever these columns work (web
   * `calendarWorkingBoundsForDates` over the roster): the scale stays the same
   * when the column filter hides a calendar that starts earlier.
   */
  boundsRanges?: { start: number; end: number }[];
  /**
   * User's visible-window override (web parity: From/Until). Widens the shared
   * time scale across all columns without clipping any booking outside it.
   */
  windowOverride?: GridWindowOverride | null;
  /** Current time in minutes-since-midnight, or null when not viewing today. */
  nowMinutes: number | null;
  onBlockPress: (bookingId: string) => void;
  /** Empty-slot tap → carries the column's practitioner id + the snapped time. */
  onEmptyPress: (practitionerId: string, time: string) => void;
  /** Tap a manual block → carries the column's practitioner id + the block's id. */
  onTimeBlockPress?: (practitionerId: string, blockId: string) => void;
  /** Quick-status tray action on an OWN booking (Confirm / Start / Complete …). */
  onStatusChange?: (bookingIds: string[], status: string) => void;
  /** Arrived toggle on an OWN booking. */
  onArrivalToggle?: (bookingIds: string[], arrived: boolean) => void;
  /** Per-booking compliance flags (bookingId → flag) for the corner dot (own columns). */
  complianceFlags?: Record<string, ComplianceBookingFlag>;
  /** Hold-drag MOVE release on an OWN column → new "HH:mm" (keeps the practitioner). */
  onDragReschedule?: (bookingId: string, newTime: string) => void;
  /** Hold-RESIZE release on an OWN column → the new duration in minutes. */
  onDragResize?: (bookingId: string, newDurationMinutes: number) => void;
  /** A drag/resize was refused (overlap) → surface a "slot taken" message. */
  onDragConflictReject?: () => void;
  /**
   * Drag-onto-another-column release → reassign (new time + target calendar).
   * The target is always a column of the booking's own venue: an own column
   * for an own booking, one of the partner's calendars for a linked one (a
   * linked target arrives as its column key, `linked:<venueId>:<calendarId>`).
   */
  onDragMoveToColumn?: (
    bookingId: string,
    newTime: string,
    targetCalendarId: string,
    fromCalendarId: string,
  ) => void;
  /** A move was dropped on another venue's column and refused (web: "…within the same venue"). */
  onDragColumnReject?: (bookingId: string, newTime: string, targetColumnId: string) => void;
  /** Bookings with an in-flight move/resize — drives each block's pending + snap-home. */
  pendingActionIds?: Set<string>;
  /**
   * Finds an own service's processing pattern by id, for bookings without a
   * snapshot (see `lib/calendar/processing-gaps`). A linked column carries its
   * own lookup on the column.
   */
  processingPatternFor?: ProcessingPatternLookup | null;
  refreshing?: boolean;
  onRefresh?: () => void;
  /**
   * Where each booking stands in its visit, counted over every row the diary
   * holds for the day (split-visit plan G15), including columns the filter
   * leaves out. Omitted, the chips count the columns drawn here.
   */
  visitPositions?: Map<string, VisitPosition>;
  /**
   * Compact day rows (web parity: the toolbar "Compact" toggle) — shrink the
   * shared vertical scale so the whole day fits the measured viewport (floored
   * at the web's 16px/15min legibility scale). Blocks shrink with the scale
   * (density rules drop text rows/actions) and the resize affordance is hidden.
   */
  compact?: boolean;
  /**
   * Render at full intrinsic height inside a plain View instead of the grid's
   * own vertical ScrollView, so a PARENT scroll container owns the vertical
   * scroll (a linked venue's card on the linked calendar screen, the calendar
   * tab's single linked venue view). Same reason as `CalendarDayGrid`: a
   * same-axis ScrollView stacked inside another swallows the parent's pan. The
   * horizontal column scroll is orthogonal and stays. `refreshing`/`onRefresh`
   * are then owned by the parent and ignored here, and compact mode renders at
   * its floor scale, since the fit needs a viewport to measure.
   */
  embedded?: boolean;
  /**
   * Draw the column-header row (default true). A partner's own view with a
   * single column leaves it out, so it reads like the own single-calendar
   * grid, which has none: the card above names the calendar instead.
   */
  showColumnHeaders?: boolean;
};

/**
 * Lay out one column's bookings into lanes on TRUE minute ranges. One bar per
 * row (web #187): a visit's services are independent bars that carry a chip,
 * the visit's colour and a spine where two of them touch.
 */
function positionColumn(
  bookings: CalendarGridBooking[],
  gridStartMin: number,
  pxPerMinute: number,
  minBlockHeight: number,
  processingPatternFor: ProcessingPatternLookup | null | undefined,
  /** Where each row stands in its visit, counted over the whole day (every column). */
  siblings?: Map<string, VisitPosition>,
): PositionedBooking[] {
  const items = bookings.map((booking) => {
    const start = timeToMinutes(booking.startTime);
    let end = booking.endTime ? timeToMinutes(booking.endTime) : start + DEFAULT_DURATION_MINUTES;
    if (end <= start) end = start + DEFAULT_DURATION_MINUTES;
    return { booking, start, end };
  });
  const raw = clusterCalendarBookings(items, siblings);

  // Nesting + lanes on true minute ranges (web `layoutOverlapClusters`, #177):
  // a booking taken inside another's processing gap rides in the host's lane,
  // drawn over the host's band; whatever still overlaps splits into lanes.
  const gapsByLead = new Map<string, MinuteRange[]>();
  const spanById = new Map<string, number>();
  for (const cluster of raw) {
    gapsByLead.set(
      cluster.lead.id,
      clusterProcessingGaps(cluster.bookings, processingPatternFor, DEFAULT_DURATION_MINUTES),
    );
    spanById.set(cluster.lead.id, cluster.end - cluster.start);
  }
  const lanes = layoutOverlapClusters(
    raw.map(({ lead, start, end }) => ({ key: lead.id, start, end, gaps: gapsByLead.get(lead.id) })),
  );
  const laneInputs: LaneInput[] = raw.map(({ lead, start, end }) => ({
    id: lead.id,
    top: (start - gridStartMin) * pxPerMinute,
    bottom: (end - gridStartMin) * pxPerMinute,
  }));
  // True extents; the degenerate floor grows a block only into free space, so a
  // bar never runs past the start of the next booking in its lane.
  const heights = computeBlockHeights(
    laneInputs.map((input) => ({ ...input, laneIndex: lanes.get(input.id)?.laneIndex ?? 0 })),
    minBlockHeight,
  );

  return raw.map((cluster) => {
    const { lead, start, end } = cluster;
    const lane: BookingClusterLayout = lanes.get(lead.id) ?? { laneIndex: 0, laneCount: 1 };
    // What the bar paints and leaves open (web #185); see CalendarDayGrid.
    const paint = clusterPaintRegions(cluster.bookings, processingPatternFor, DEFAULT_DURATION_MINUTES);
    // A host keeps its text and buttons off the bars nested in it, off its
    // own free time, and (on a visit) off the later services' own labels; see
    // the same step in CalendarDayGrid.
    const firstSegment = paint.segments[0];
    const laterSegments = paint.segments.slice(1);
    const covered = [
      ...(lane.nestedRanges ?? []),
      ...paint.holes,
      ...(laterSegments.length > 0 && firstSegment ? [{ start: firstSegment.activeEnd, end }] : []),
    ];
    const regions = covered.length > 0 ? hostRegionsAroundNested({ start, end }, covered, 0) : null;
    const lastBuffer = paint.bufferBands[paint.bufferBands.length - 1] ?? null;
    // One service of a visit (web #187): chip, seams within this column, and
    // the colour of the visit's earliest service on the day.
    const visitEdges = cluster.visit
      ? visitTouchingEdges({
          row: lead,
          rows: bookings,
          columnIdOf: () => 'column',
          spanMinutesOf: (row) => spanById.get(row.id) ?? DEFAULT_DURATION_MINUTES,
          toMinutes: timeToMinutes,
        })
      : null;
    return {
      cluster,
      top: (start - gridStartMin) * pxPerMinute,
      height: heights.get(lead.id) ?? (end - start) * pxPerMinute,
      laneIndex: lane.laneIndex,
      laneCount: lane.laneCount,
      durationMinutes: end - start,
      timeLabel: `${minutesToTime(start)}–${minutesToTime(end)}`,
      visitChip: cluster.visit ? visitChipLabel(cluster.visit) : null,
      spineTop: visitEdges?.top ?? false,
      spineBottom: visitEdges?.bottom ?? false,
      // Own status colour per service (see CalendarDayGrid for why).
      paletteStatus: null,
      conflictIds: cluster.visit
        ? bookings
            .filter(
              (b) =>
                siblingVisitKey(b) === cluster.visit!.groupId &&
                !CONFLICT_IGNORED_STATUSES.has(b.status),
            )
            .map((b) => b.id)
        : cluster.ids,
      nestedInKey: lane.nestedInKey,
      nestDepth: lane.nestDepth,
      pieces: paint.pieces.map((piece) => ({
        top: (piece.start - start) * pxPerMinute,
        height: (piece.end - piece.start) * pxPerMinute,
      })),
      segments: laterSegments.map((segment) => ({
        top: (segment.start - start) * pxPerMinute,
        height: (segment.activeEnd - segment.start) * pxPerMinute,
        serviceName: segment.booking.serviceName ?? '',
        timeLabel: `${minutesToTime(segment.start)}–${minutesToTime(segment.end)}`,
      })),
      freeTaps: paint.freeTaps.map((tap) => ({
        top: (tap.start - start) * pxPerMinute,
        height: (Math.min(tap.end, end) - tap.start) * pxPerMinute,
        startMinute: tap.start,
        endMinute: Math.min(tap.end, end),
      })),
      bufferBand: lastBuffer
        ? {
            top: (lastBuffer.start - start) * pxPerMinute,
            height: (lastBuffer.end - lastBuffer.start) * pxPerMinute,
          }
        : null,
      contentInset: regions
        ? {
            top: (regions.textStart - start) * pxPerMinute,
            height: Math.max(0, (regions.textEnd - regions.textStart) * pxPerMinute),
          }
        : undefined,
    };
  });
}

/**
 * Multi-calendar day view. Shares one time scale across every column so the
 * gutter, hour lines and now-line line up across all practitioners.
 */
export function AllCalendarsDayGrid({
  calendars,
  venueHours,
  onAmendHours,
  boundsRanges,
  windowOverride,
  nowMinutes,
  onBlockPress,
  onEmptyPress,
  onTimeBlockPress,
  onStatusChange,
  onArrivalToggle,
  complianceFlags,
  onDragReschedule,
  onDragResize,
  onDragConflictReject,
  onDragMoveToColumn,
  onDragColumnReject,
  pendingActionIds,
  processingPatternFor,
  refreshing = false,
  onRefresh,
  compact = false,
  embedded = false,
  showColumnHeaders = true,
  visitPositions: visitPositionsFromDiary,
}: AllCalendarsDayGridProps) {
  const { colors } = useTheme();

  // Measured height of the vertical scroll viewport — compact mode fits the
  // whole day into it. 0 until the first layout (compact then uses its floor).
  const [viewportHeight, setViewportHeight] = useState(0);

  // Measured width of the columns ScrollView (excludes the sticky time gutter).
  // Drives fill-to-width column sizing so a handful of calendars span the screen
  // instead of leaving dead space on a tablet; until measured it falls back to
  // the min width (the grid scrolls). Mirrors the web's flex-1 + min-w columns:
  // phones get one nearly full-screen column (peek + swipe for the rest), wider
  // viewports the 240px desktop floor — wide enough for name + quick actions.
  const [columnsViewportWidth, setColumnsViewportWidth] = useState(0);
  const columnWidth = useMemo(
    () =>
      computeFillColumnWidth(
        columnsViewportWidth,
        calendars.length,
        COLUMN_GAP,
        computeColumnMinWidth(columnsViewportWidth),
      ),
    [columnsViewportWidth, calendars.length],
  );
  /** Horizontal distance between adjacent columns (width + gap) — converts a
   *  cross-column drag's translationX into a target-column delta. */
  const columnPitch = columnWidth + COLUMN_GAP;

  // Cross-column drag: a bar converts its finger travel into a column delta, so
  // every column is addressed by its index in `calendars`, and each column is
  // told the index range it may drop on (its own venue's columns; own columns
  // come FIRST, then each partner's calendars together). `liftedColumn` holds
  // the index of the column currently being dragged (or -1); each column reads
  // it to raise its z-order so the dragged block can float over its neighbours.
  const liftedColumn = useSharedValue(-1);
  const columnIds = useMemo(() => calendars.map((c) => c.calendarId), [calendars]);
  const moveRanges = useMemo(() => columnMoveRanges(calendars), [calendars]);
  // Columns that refuse a dropped bar wherever it came from (a paused calendar).
  const blockedDropIndexes = useMemo(() => columnsRefusingDrops(calendars), [calendars]);
  // A visit's services may sit on different columns (web #187): the chip
  // counts every service on the day, the columns the filter hides included
  // when the diary hands them in (G15). Each bar wears its own status colour.
  const allBookings = useMemo(() => calendars.flatMap((c) => c.bookings), [calendars]);
  const visitPositions = useMemo(
    () => visitPositionsFromDiary ?? visitSiblingIndex(allBookings),
    [visitPositionsFromDiary, allBookings],
  );

  // ── Edge auto-scroll during a cross-column drag ───────────────────────────
  // The columns ScrollView is frozen while a drag is armed (the pan owns the
  // gesture), so a frame loop nudges it once the dragging finger reaches an edge,
  // letting off-screen own columns become drop targets. `autoScrollDelta` (how far
  // we've scrolled since arm) is fed back to the block so its visual offset + its
  // target-column math stay aligned with the finger as the columns slide past.
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollOffset = useSharedValue(0);
  const viewportW = useSharedValue(0);
  const contentW = useSharedValue(0);
  const dragAbsX = useSharedValue(-1);
  const autoScrollDelta = useSharedValue(0);
  const dragStartScroll = useSharedValue(0);
  const scrollTarget = useSharedValue(0);

  useEffect(() => {
    contentW.value = calendars.length * columnPitch;
  }, [calendars.length, columnPitch, contentW]);

  const scrollHandler = useAnimatedScrollHandler((e) => {
    scrollOffset.value = e.contentOffset.x;
  });

  const autoScroll = useFrameCallback(() => {
    'worklet';
    // Arm/disarm + baseline are handled in the reaction below; this guards the
    // brief deactivation lag and the pre-layout (viewportW === 0) window.
    if (dragAbsX.value < 0 || viewportW.value <= 0) return;
    // Left of the columns is the sticky time gutter; right edge is one viewport on.
    const left = TIME_GUTTER_WIDTH;
    const right = left + viewportW.value;
    let step = 0;
    if (dragAbsX.value < left + SCROLL_EDGE) step = -SCROLL_SPEED;
    else if (dragAbsX.value > right - SCROLL_EDGE) step = SCROLL_SPEED;
    if (step !== 0) {
      const maxScroll = Math.max(0, contentW.value - viewportW.value);
      const next = Math.min(maxScroll, Math.max(0, scrollTarget.value + step));
      if (next !== scrollTarget.value) {
        scrollTarget.value = next;
        scrollTo(scrollRef, next, 0, false);
      }
    }
    autoScrollDelta.value = scrollTarget.value - dragStartScroll.value;
  }, false);

  // Run the auto-scroll frame loop ONLY while a cross-column drag is active — an
  // always-on frame callback would keep the UI thread awake every frame.
  const setAutoScrollActive = useCallback(
    (a: boolean) => autoScroll.setActive(a),
    [autoScroll],
  );
  // The React Compiler immutability rule false-positives on Reanimated shared-value
  // writes inside this reaction — it runs on the UI thread as a worklet, where
  // mutating `.value` is the intended pattern (the useFrameCallback above does the
  // same, but that hook is special-cased by the rule and this one isn't). Same known
  // suppression as the viewportW onLayout write further down.
  /* eslint-disable react-hooks/immutability */
  useAnimatedReaction(
    () => dragAbsX.value >= 0,
    (active, was) => {
      if (active === was) return;
      if (active) {
        // Arm deterministically on the UI thread: anchor the scroll baseline so
        // the delta starts at 0 (don't rely on a frame ticking at the right moment).
        dragStartScroll.value = scrollOffset.value;
        scrollTarget.value = scrollOffset.value;
      } else {
        // Disarm: zero the delta so the NEXT drag can't inherit a stale offset.
        autoScrollDelta.value = 0;
      }
      runOnJS(setAutoScrollActive)(active);
    },
  );
  /* eslint-enable react-hooks/immutability */

  // Shared bounds across ALL columns so every column uses the same time scale.
  const { startHour, endHour, gridStartMin } = useMemo(() => {
    const ranges: { start: number; end: number }[] = [];
    for (const cal of calendars) {
      for (const wh of cal.workingHours) {
        ranges.push({ start: timeToMinutes(wh.start), end: timeToMinutes(wh.end) });
      }
      // The widest span anything is scheduled open: the venue's hours OR any
      // column's own (web 2026-09-10), so a calendar working past closing is
      // always drawn, with the stripes explaining the difference.
      const columnVenueHours = cal.venueHours ?? venueHours;
      if (columnVenueHours?.kind === 'open') {
        for (const period of columnVenueHours.periods) {
          ranges.push({ start: period.start, end: period.end });
        }
      }
      for (const b of cal.bookings) {
        const start = timeToMinutes(b.startTime);
        const end = b.endTime ? timeToMinutes(b.endTime) : start + DEFAULT_DURATION_MINUTES;
        ranges.push({ start, end: Math.max(end, start + DEFAULT_DURATION_MINUTES) });
      }
      for (const tb of cal.timeBlocks) {
        // Closure bands are drawn in the day but must not define it: a full-day
        // band runs 00:00–23:59 and would drag every column out to midnight.
        if (isScheduleClosureBlockType(tb.blockType)) continue;
        ranges.push({ start: timeToMinutes(tb.start), end: timeToMinutes(tb.end) });
      }
      for (const s of cal.sessions) {
        ranges.push({ start: timeToMinutes(s.startTime), end: timeToMinutes(s.endTime) });
      }
      for (const sb of cal.scheduleBlocks) {
        ranges.push({ start: timeToMinutes(sb.startTime), end: timeToMinutes(sb.endTime) });
      }
    }
    // The roster's hours for the date, so hiding a column never narrows the day.
    for (const r of boundsRanges ?? []) ranges.push({ start: r.start, end: r.end });
    const bounds = computeGridBounds(ranges, windowOverride);
    return {
      startHour: bounds.startHour,
      endHour: bounds.endHour,
      gridStartMin: bounds.startHour * 60,
    };
  }, [calendars, windowOverride, venueHours, boundsRanges]);

  // Shared vertical scale: comfortable 2px/min, or compact fit-the-day-to-the-
  // viewport (web parity: measured slot height floored at 16px/15min). The fit
  // subtracts the chrome above the time canvas (scroll padding + the column-
  // header row) and a small bottom gutter.
  // The header row is the name with the day's hours under it; it grows a line
  // when any column carries a caption (a linked calendar's venue). The time
  // gutter starts below it either way, its corner holding the clock button.
  const headerHeight = !showColumnHeaders
    ? 0
    : calendars.some((c) => Boolean(c.caption))
      ? HEADER_HEIGHT + CAPTION_HEIGHT
      : HEADER_HEIGHT;
  const pxPerMinute = compact
    ? computeCompactPxPerMinute(
        viewportHeight,
        startHour,
        endHour,
        PADDING_TOP + headerHeight + COMPACT_BOTTOM_GUTTER,
      )
    : PX_PER_MINUTE;
  const minBlockHeight = compact ? COMPACT_MIN_BLOCK_HEIGHT : MIN_BLOCK_HEIGHT;
  const totalHeight = (endHour - startHour) * 60 * pxPerMinute;

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i),
    [startHour, endHour],
  );
  /** Minutes past each hour that get a gutter label at this scale (15/30/45, or fewer when compact). */
  const subMarks = useMemo(() => subHourLabelMinutes(pxPerMinute), [pxPerMinute]);

  const nowTop =
    nowMinutes != null && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60
      ? (nowMinutes - startHour * 60) * pxPerMinute
      : null;

  // The multi-column body: a sticky time gutter beside the horizontally
  // scrolling practitioner columns, sharing one time scale (full day height).
  const body = (
      <View style={styles.row}>
        {/* Sticky time gutter — hour labels shared by every column. Its top
            corner, where the header row meets the time column, holds the
            clock button (web: "Amend hours"). */}
        <View style={styles.gutter}>
          <View style={[styles.gutterCorner, { height: headerHeight }]}>
            {onAmendHours ? (
              <IconButton
                icon={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
                accessibilityLabel="Amend hours"
                variant="bordered"
                size={Math.max(28, Math.min(32, headerHeight - 4))}
                iconSize={16}
                onPress={onAmendHours}
              />
            ) : null}
          </View>
          <View style={{ height: totalHeight + PADDING_TOP }}>
            {hours.map((hour) => (
              <Text
                key={hour}
                variant="caption"
                tone="muted"
                style={[styles.gutterLabel, { top: (hour - startHour) * 60 * pxPerMinute - 7 }]}>
                {hourLabel(hour)}
              </Text>
            ))}
            {/* :15, :30 and :45, where they fit (web parity 2026-11-18). */}
            {hours.slice(0, -1).flatMap((hour) =>
              subMarks.map((minute) => (
                <Text
                  key={`${hour}:${minute}`}
                  variant="caption"
                  tone="muted"
                  style={[
                    styles.gutterLabel,
                    styles.subHourLabel,
                    { top: ((hour - startHour) * 60 + minute) * pxPerMinute - 6 },
                  ]}>
                  {subHourLabel(hour, minute)}
                </Text>
              )),
            )}
          </View>
        </View>

        {/* Columns scroll horizontally; the gutter stays put. */}
        <Animated.ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            // eslint-disable-next-line react-hooks/immutability -- shared-value write from a layout handler (supported Reanimated pattern)
            viewportW.value = w;
            // Re-fit the column widths to the measured viewport (and on rotation).
            setColumnsViewportWidth(w);
          }}>
          <View>
            {/* Column headers (practitioner names); a single-column partner
                view leaves them out (see `showColumnHeaders`). */}
            {showColumnHeaders ? (
              <View testID="column-headers" style={[styles.headerRow, { height: headerHeight }]}>
                {calendars.map((cal) => {
                  // Every column reads neutral, a linked one included; only an
                  // explicit accent tints a header.
                  const tint = cal.accent ?? null;
                  return (
                    <View
                      key={cal.calendarId}
                      style={[
                        styles.headerCell,
                        { width: columnWidth, borderColor: tint ?? colors.border },
                        tint ? { backgroundColor: hexToRgba(tint, 0.1) } : null,
                      ]}>
                      <View style={styles.headerName}>
                        <Text
                          variant="label"
                          numberOfLines={1}
                          style={[styles.headerNameText, tint ? { color: tint } : null]}>
                          {cal.calendarName}
                        </Text>
                        {cal.badge ? <Badge label={cal.badge} tone="warning" /> : null}
                      </View>
                      {/* The hours this column can be booked today, under its name: its own
                          hours inside the business's (AP-14, as the web's header). */}
                      <ColumnHours
                        hours={columnHoursLabel(cal.workingHours, cal.venueHours ?? venueHours)}
                        style={[styles.headerHours, tint ? { color: tint } : null]}
                        muted={!tint}
                      />
                      {cal.caption ? (
                        <Text
                          variant="caption"
                          tone={tint ? undefined : 'muted'}
                          numberOfLines={1}
                          style={[styles.headerCaption, tint ? { color: tint } : null]}>
                          {cal.caption}
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}

            <View style={{ height: totalHeight }}>
              {/* Shared hour rows across the full column band: the hour line,
                  the same subtle alternate-hour banding and lighter half-hour
                  line as the single-calendar grid (web parity), so a partner's
                  columns read like own ones (owner's finding, 2026-09-06). */}
              {hours.map((hour, index) => {
                const isLast = hour === endHour;
                return (
                  <View
                    key={hour}
                    pointerEvents="none"
                    style={[
                      styles.hourRow,
                      {
                        top: (hour - startHour) * 60 * pxPerMinute,
                        height: isLast ? 0 : 60 * pxPerMinute,
                      },
                    ]}>
                    {/* One step darker than before (web #185), as the single grid. */}
                    <View style={[styles.hourLine, { backgroundColor: colors.borderStrong }]} />
                    {!isLast ? (
                      <>
                        {index % 2 === 1 ? (
                          <View
                            testID="hour-band"
                            style={[styles.hourBand, { backgroundColor: colors.text, opacity: 0.045 }]}
                          />
                        ) : null}
                        <View
                          style={[
                            styles.halfHourLine,
                            { top: 30 * pxPerMinute, backgroundColor: colors.border },
                          ]}
                        />
                        {subMarks.includes(15)
                          ? [15, 45].map((minute) => (
                              <View
                                key={minute}
                                style={[
                                  styles.halfHourLine,
                                  styles.quarterHourLine,
                                  { top: minute * pxPerMinute, backgroundColor: colors.border },
                                ]}
                              />
                            ))
                          : null}
                      </>
                    ) : null}
                  </View>
                );
              })}

              {/* Now-line spanning all columns. */}
              {nowTop != null ? (
                <View
                  pointerEvents="none"
                  style={[styles.nowLine, { top: nowTop, backgroundColor: colors.danger }]}
                />
              ) : null}

              {/* Explicit height so each column (and its absolute-fill empty-tap
                  Pressable) spans the full grid: the column's children are all
                  absolutely positioned, so without this the column collapses to
                  0px and empty-slot taps never register (only the explicitly-
                  sized appointment blocks would be tappable). Columns stretch to
                  this height via the row's default alignItems: 'stretch'. */}
              <View style={[styles.columnsRow, { height: totalHeight }]}>
                {calendars.map((cal, index) => (
                  <DayColumn
                    key={cal.calendarId}
                    column={cal}
                    visitPositions={visitPositions}
                    columnIndex={index}
                    columnWidth={columnWidth}
                    columnPitch={columnPitch}
                    columnIds={columnIds}
                    moveRange={moveRanges[index]!}
                    blockedDropIndexes={blockedDropIndexes}
                    liftedColumn={liftedColumn}
                    dragAbsX={dragAbsX}
                    autoScrollDelta={autoScrollDelta}
                    gridStartMin={gridStartMin}
                    startHour={startHour}
                    endHour={endHour}
                    // Closed-shading is per column: a linked venue's hours differ
                    // from the host's, so each column shades its OWN closed time
                    // (own columns fall back to the grid-level venueHours).
                    closedRanges={venueClosedRanges(
                      cal.venueHours ?? venueHours,
                      startHour * 60,
                      endHour * 60,
                    )}
                    pxPerMinute={pxPerMinute}
                    minBlockHeight={minBlockHeight}
                    onBlockPress={onBlockPress}
                    onEmptyPress={onEmptyPress}
                    onTimeBlockPress={onTimeBlockPress}
                    onStatusChange={onStatusChange}
                    onArrivalToggle={onArrivalToggle}
                    complianceFlags={complianceFlags}
                    onDragReschedule={onDragReschedule}
                    // Compact rows are too short for a usable resize grip — hide
                    // the affordance and disable the resize gesture (web parity).
                    onDragResize={compact ? undefined : onDragResize}
                    onDragConflictReject={onDragConflictReject}
                    onDragMoveToColumn={onDragMoveToColumn}
                    onDragColumnReject={onDragColumnReject}
                    pendingActionIds={pendingActionIds}
                    processingPatternFor={cal.processingPatternFor ?? processingPatternFor}
                  />
                ))}
              </View>
            </View>
          </View>
        </Animated.ScrollView>
      </View>
  );

  // Embedded: hand vertical scrolling to the parent (see the prop).
  if (embedded) {
    return (
      <View style={styles.embeddedContent}>
        <FixedTextScale>{body}</FixedTextScale>
      </View>
    );
  }

  return (
    <ScrollView
      // Compact mode fits the day to this viewport — measure it (and re-measure
      // on rotation / window resize).
      onLayout={(e) => setViewportHeight(e.nativeEvent.layout.height)}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brand}
            colors={[colors.brand]}
          />
        ) : undefined
      }>
      {/* The diary grid is fixed-size layout: its text keeps the 130% cap (AX-8). */}
      <FixedTextScale>{body}</FixedTextScale>
    </ScrollView>
  );
}

/** One practitioner's vertical strip of bookings + overlays. */
function DayColumn({
  column,
  columnIndex,
  columnWidth,
  columnPitch,
  columnIds,
  moveRange,
  blockedDropIndexes,
  liftedColumn,
  dragAbsX,
  autoScrollDelta,
  gridStartMin,
  startHour,
  endHour,
  pxPerMinute,
  minBlockHeight,
  closedRanges,
  onBlockPress,
  onEmptyPress,
  onTimeBlockPress,
  onStatusChange,
  onArrivalToggle,
  complianceFlags,
  onDragReschedule,
  onDragResize,
  onDragConflictReject,
  onDragMoveToColumn,
  onDragColumnReject,
  pendingActionIds,
  processingPatternFor,
  visitPositions,
}: {
  column: AllCalendarColumn;
  /** See `positionColumn`: a visit's chip counts the whole day, not one column. */
  visitPositions?: Map<string, VisitPosition>;
  /** This column's index in the grid (own columns are first). */
  columnIndex: number;
  /** Resolved (fill-to-width) column width. */
  columnWidth: number;
  /** Column width + gap — the cross-column drag's translationX→column conversion. */
  columnPitch: number;
  /** Every column's calendar id, indexed — target index → calendar id at drop. */
  columnIds: string[];
  /** The index range a bar of this column may be dropped on (its venue's columns). */
  moveRange: ColumnMoveRange;
  /** Column indexes that take no dropped bar (see `AllCalendarColumn.acceptsDrops`). */
  blockedDropIndexes: number[];
  /** Shared "which column is dragging" value (this column lifts when it matches). */
  liftedColumn: SharedValue<number>;
  dragAbsX: SharedValue<number>;
  autoScrollDelta: SharedValue<number>;
  gridStartMin: number;
  startHour: number;
  endHour: number;
  /** Shared vertical scale (px per minute) — comfortable or the compact fit. */
  pxPerMinute: number;
  /** Visual floor for a block's height at the current scale. */
  minBlockHeight: number;
  /** This column's out-of-hours / closed-day minute ranges (already resolved). */
  closedRanges: { start: number; end: number }[];
  onBlockPress: (bookingId: string) => void;
  onEmptyPress: (practitionerId: string, time: string) => void;
  onTimeBlockPress?: (practitionerId: string, blockId: string) => void;
  onStatusChange?: (bookingIds: string[], status: string) => void;
  onArrivalToggle?: (bookingIds: string[], arrived: boolean) => void;
  complianceFlags?: Record<string, ComplianceBookingFlag>;
  onDragReschedule?: (bookingId: string, newTime: string) => void;
  onDragResize?: (bookingId: string, newDurationMinutes: number) => void;
  onDragConflictReject?: () => void;
  onDragMoveToColumn?: (
    bookingId: string,
    newTime: string,
    targetCalendarId: string,
    fromCalendarId: string,
  ) => void;
  onDragColumnReject?: (bookingId: string, newTime: string, targetColumnId: string) => void;
  pendingActionIds?: Set<string>;
  processingPatternFor?: ProcessingPatternLookup | null;
}) {
  const { colors, isDark } = useTheme();
  /**
   * Whether this column's bars take actions and gestures: every own column,
   * and a linked column the grant lets us edit (web
   * `linkedColumnUsesNativeGrid`), unless the column is `readOnly` (someone
   * else's, for a View only or Hidden person). The rest draw a static,
   * tap-to-open bar.
   */
  const interactive = (!column.linked || column.editable === true) && column.readOnly !== true;
  const positioned = useMemo(
    () =>
      positionColumn(
        column.bookings,
        gridStartMin,
        pxPerMinute,
        minBlockHeight,
        processingPatternFor,
        visitPositions,
      ),
    [
      column.bookings,
      gridStartMin,
      pxPerMinute,
      minBlockHeight,
      processingPatternFor,
      visitPositions,
    ],
  );

  /**
   * A quick action on a bar writes that bar's booking (web #187); a row
   * already in the target state is skipped. One stable handler per column
   * rather than a closure per bar.
   */
  const clusterByLeadId = useMemo(() => {
    const map = new Map<string, CalendarBookingCluster>();
    for (const item of positioned) map.set(item.cluster.lead.id, item.cluster);
    return map;
  }, [positioned]);

  const handleBarStatusChange = useMemo(
    () =>
      onStatusChange
        ? (leadId: string, status: string) => {
            const cluster = clusterByLeadId.get(leadId);
            const ids = cluster ? statusChangeTargets(cluster, status) : [leadId];
            if (ids.length > 0) onStatusChange(ids, status);
          }
        : undefined,
    [clusterByLeadId, onStatusChange],
  );

  const handleBarArrivalToggle = useMemo(
    () =>
      onArrivalToggle
        ? (leadId: string, arrived: boolean) => {
            const cluster = clusterByLeadId.get(leadId);
            const ids = cluster ? arrivalToggleTargets(cluster, arrived) : [leadId];
            if (ids.length > 0) onArrivalToggle(ids, arrived);
          }
        : undefined,
    [clusterByLeadId, onArrivalToggle],
  );

  // One explanation per minute (web 2026-09-10): this column's closed minutes
  // (its venue's, or a partner's own on a linked column) and the calendar's
  // own are partitioned into venue-only, calendar-only and both.
  const overlays = useMemo(
    () =>
      partitionClosureBands<CalendarTimeBlock>({
        venueClosed: closedRanges,
        entries: clampClosureBlocksToWindow(
          column.timeBlocks
            .map((block) => {
              const start = timeToMinutes(block.start);
              const end = timeToMinutes(block.end);
              return { block, start, end };
            })
            .filter(({ start, end }) => end > start),
          startHour * 60,
          endHour * 60,
        ),
        columnName: column.calendarName,
        linked: column.linked === true ? (column.linkedClosures ?? 'template') : undefined,
        keyPrefix: column.calendarId,
      }),
    [
      column.timeBlocks,
      column.calendarName,
      column.calendarId,
      column.linked,
      column.linkedClosures,
      closedRanges,
      startHour,
      endHour,
    ],
  );

  const sessions = useMemo(
    () =>
      column.sessions
        .map((session) => {
          const start = timeToMinutes(session.startTime);
          const end = timeToMinutes(session.endTime);
          return { session, start, end };
        })
        .filter(({ start, end }) => end > start),
    [column.sessions],
  );

  const scheduleBlocks = useMemo(
    () =>
      column.scheduleBlocks
        .map((block) => {
          const start = timeToMinutes(block.startTime);
          const end = timeToMinutes(block.endTime);
          return { block, start, end };
        })
        .filter(({ start, end }) => end > start),
    [column.scheduleBlocks],
  );

  // Gap-clamped heights per overlay layer — each stacks on its own, and each
  // gets the same "a bar never runs past the next one" guarantee as bookings.
  const overlayHeights = useMemo(
    () =>
      computeRangeHeights(
        overlays.map(({ block, start, end }) => ({ id: block.id, start, end })),
        gridStartMin,
        pxPerMinute,
        minBlockHeight,
      ),
    [overlays, gridStartMin, pxPerMinute, minBlockHeight],
  );
  const sessionHeights = useMemo(
    () =>
      computeRangeHeights(
        sessions.map(({ session, start, end }) => ({ id: session.id, start, end })),
        gridStartMin,
        pxPerMinute,
        minBlockHeight,
      ),
    [sessions, gridStartMin, pxPerMinute, minBlockHeight],
  );
  const scheduleHeights = useMemo(
    () =>
      computeRangeHeights(
        scheduleBlocks.map(({ block, start, end }) => ({ id: block.id, start, end })),
        gridStartMin,
        pxPerMinute,
        minBlockHeight,
      ),
    [scheduleBlocks, gridStartMin, pxPerMinute, minBlockHeight],
  );

  // Conflict inputs for the hold-drag/resize gesture on an interactive column:
  // every wall-holding range in THIS column (bookings minus Cancelled/No-Show,
  // manual blocks, capacity sessions, schedule blocks), plus the column's open
  // hours (a drop outside them is allowed but flagged amber). A read-only linked
  // column never drags, so these go unused there.
  const busyRanges = useMemo<(BusyRange & { id: string })[]>(() => {
    const out: (BusyRange & { id: string })[] = [];
    for (const b of column.bookings) {
      if (CONFLICT_IGNORED_STATUSES.has(b.status)) continue;
      const start = timeToMinutes(b.startTime);
      let end = b.endTime ? timeToMinutes(b.endTime) : start + DEFAULT_DURATION_MINUTES;
      if (end <= start) end = start + DEFAULT_DURATION_MINUTES;
      // A processing gap is free time for the drag check too (web parity); the
      // server takes a booking inside another's gap.
      const gaps = processingGapRanges(
        start,
        end,
        bookingProcessingBlocks(b, processingPatternFor, end - start),
      );
      out.push(...occupiedRangesMinusGaps(b.id, start, end, gaps));
    }
    // R17-2: breaks and closures are advice, not walls (see occupying-blocks).
    // They stay drawn; they just stop refusing the drop.
    for (const { block, start, end } of overlays) {
      if (!isOccupyingBlock(block.blockType)) continue;
      out.push({ id: block.id, start, end });
    }
    for (const { session, start, end } of sessions) out.push({ id: session.id, start, end });
    for (const { block, start, end } of scheduleBlocks) out.push({ id: block.id, start, end });
    return out;
  }, [column.bookings, overlays, sessions, scheduleBlocks, processingPatternFor]);

  const workingRanges = useMemo<BusyRange[]>(() => {
    const working = column.workingHours.map((wh) => ({
      start: timeToMinutes(wh.start),
      end: timeToMinutes(wh.end),
    }));
    // A break sits inside working hours, so cutting it out is what earns the
    // amber note on a drop over it — see the same step in CalendarDayGrid.
    const nonWorking = overlays
      .filter(({ block }) => isNonWorkingBlock(block.blockType))
      .map(({ start, end }) => ({ start, end }));
    return narrowWorkingRanges(working, nonWorking);
  }, [column.workingHours, overlays]);

  // Only an explicit accent washes a column; a linked one is drawn like an own one.
  const accent = column.accent ?? null;

  // Raise this column's DRAW ORDER (zIndex only — NOT elevation) while ITS block
  // is being dragged, so the dragged block can travel over the neighbouring
  // columns (RN paints later siblings on top otherwise). We deliberately avoid
  // `elevation`: it would cast a Material shadow over the whole column on Android,
  // changing the column's appearance mid-drag. The dragged block keeps its own
  // lift/shadow (as in the single-calendar grid); the column itself must not move.
  const liftStyle = useAnimatedStyle(() => ({
    zIndex: liftedColumn.value === columnIndex ? 50 : 0,
  }));

  return (
    <Animated.View
      style={[
        styles.column,
        { width: columnWidth, borderColor: accent ?? colors.border },
        accent ? { backgroundColor: hexToRgba(accent, 0.05) } : null,
        liftStyle,
      ]}>
      {/* Empty-slot tap layer (blocks/overlays render above). */}
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityLabel={`Tap an empty slot to add a booking for ${column.calendarName}`}
        onPress={(event) => {
          const y = event.nativeEvent.locationY;
          const minutes = startHour * 60 + y / pxPerMinute;
          const snapped = Math.round(minutes / TAP_SNAP_MINUTES) * TAP_SNAP_MINUTES;
          // Clamp to the visible window (a tap below the last hour line must not
          // map past endHour, which minutesToTime would cap at 23:59).
          const clamped = Math.min(Math.max(snapped, startHour * 60), endHour * 60);
          onEmptyPress(column.calendarId, minutesToTime(clamped));
        }}
      />

      {/* Blocked-time overlays, and the closure stripes that say why a column
          is empty — venue closed (rose), this calendar unavailable (sky),
          both or a linked venue's hours (slate), on leave (violet) — each
          labelled with its cause and minutes (web 2026-09-10). */}
      {overlays.map(({ block, start, end }) => {
        const look = closureBandLook(block.blockType, isDark);
        const manual = manualBlockLook(isDark);
        const height = overlayHeights.get(block.id) ?? (end - start) * pxPerMinute;
        // Only a block someone made takes the tap. A stripe lets it through to the slot beneath, so
        // a closed time can still be booked anyway.
        const editable = !look && block.isEditable === true && !!onTimeBlockPress;
        return (
          <Pressable
            key={block.id}
            pointerEvents={editable ? 'auto' : 'none'}
            accessibilityRole={editable ? 'button' : undefined}
            accessibilityLabel={
              editable
                ? `${block.label?.trim() || 'Time blocked'}, tap to edit`
                : look
                  ? block.label?.trim() || undefined
                  : undefined
            }
            onPress={() => {
              if (editable) onTimeBlockPress?.(column.calendarId, block.id);
            }}
            style={[
              look ? styles.closureBand : styles.overlay,
              {
                top: (start - gridStartMin) * pxPerMinute,
                height,
                backgroundColor: (look ?? manual).backgroundColor,
                borderColor: (look ?? manual).borderColor,
              },
              !look && { borderLeftWidth: 3, borderLeftColor: manual.accent },
            ]}>
            {/* A short band has no room for a label, and a clipped one reads as
                a glitch — the tint alone still says "not available". */}
            {!look || height >= 26 ? (
              <Text
                variant="caption"
                numberOfLines={1}
                style={look ? { color: look.labelColor } : [styles.blockLabel, { color: manual.labelColor }]}>
                {block.label?.trim() || 'Time blocked'}
              </Text>
            ) : null}
          </Pressable>
        );
      })}

      {/* Class/event capacity blocks (indigo) */}
      {sessions.map(({ session, start, end }) => (
        <View
          key={session.id}
          pointerEvents="none"
          style={[
            styles.session,
            {
              top: (start - gridStartMin) * pxPerMinute,
              height: sessionHeights.get(session.id) ?? (end - start) * pxPerMinute,
              backgroundColor: `${SESSION_ACCENT}1F`,
              borderColor: SESSION_ACCENT,
            },
          ]}>
          <Text variant="caption" numberOfLines={1} style={{ color: SESSION_ACCENT }}>
            {session.bookedCount}/{session.capacity}
          </Text>
        </View>
      ))}

      {/* Class / event / resource blocks from the schedule feed — read-only,
          named, accent-coloured. Disjoint from `sessions` (different feed). */}
      {scheduleBlocks.map(({ block, start, end }) => {
        const height = scheduleHeights.get(block.id) ?? (end - start) * pxPerMinute;
        return (
          <View
            key={block.id}
            pointerEvents="none"
            accessibilityLabel={`${block.title}${
              block.capacityLabel ? `, ${block.capacityLabel}` : ''
            }`}
            style={[
              styles.scheduleBlock,
              {
                top: (start - gridStartMin) * pxPerMinute,
                height,
                backgroundColor: hexToRgba(block.accent, 0.12),
                borderColor: block.accent,
              },
            ]}>
            <Text variant="caption" numberOfLines={1} style={{ color: block.accent }}>
              {block.title}
            </Text>
            {height >= 40 && block.capacityLabel ? (
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {block.capacityLabel}
              </Text>
            ) : null}
          </View>
        );
      })}

      {/* Appointment blocks. Movable bookings on an interactive column (own, or
          a linked one the grant lets us edit) are hold-draggable (vertical =
          move time, bottom edge = resize) via the same proven block the single
          grid uses; a plain swipe still scrolls/pages. A read-only linked
          column's bookings are a static, tap-to-open card. */}
      {positioned.map((item) => {
        // The bar's true px width — the resolved column width split across its
        // overlap lanes. Budgets how many tray actions fit (buttons show where
        // space allows, web parity), since a multi-calendar column is far
        // narrower than the single-calendar grid's full-screen column.
        const laneWidthPx = Math.floor(columnWidth / item.laneCount);
        if (!interactive) {
          const widthPct = 100 / item.laneCount;
          return (
            <View
              key={item.cluster.lead.id}
              style={[
                styles.blockWrap,
                {
                  top: item.top,
                  height: item.height,
                  left: `${item.laneIndex * widthPct}%` as const,
                  width: `${widthPct}%` as const,
                  // A nested bar sits over its host in the host's whole lane
                  // (web #184), each level of a chain above the last.
                  zIndex: 10 + item.laneIndex + 10 * (item.nestDepth ?? 0),
                },
              ]}>
              <AppointmentBlock
                id={item.cluster.lead.id}
                guestName={item.cluster.lead.guestName}
                serviceName={item.cluster.serviceLabel}
                timeLabel={item.timeLabel}
                status={item.cluster.status}
            visitChip={item.visitChip}
            spineTop={item.spineTop}
            spineBottom={item.spineBottom}
            paletteStatus={item.paletteStatus}
                clientArrivedAt={item.cluster.lead.client_arrived_at}
                staffAttendanceConfirmedAt={item.cluster.lead.staff_attendance_confirmed_at}
                guestAttendanceConfirmedAt={item.cluster.lead.guest_attendance_confirmed_at}
                waitingForCard={item.cluster.waitingForCard}
                height={item.height}
                widthPx={laneWidthPx}
                laneIndex={item.laneIndex}
                laneCount={item.laneCount}
                nested={item.nestedInKey != null}
                pieces={item.pieces}
                segments={item.segments}
                // A read-only column takes no bookings, so its free time is
                // drawn but not tappable.
                bufferBand={item.bufferBand}
                contentInset={item.contentInset}
                onPress={onBlockPress}
              />
            </View>
          );
        }
        return (
          <DraggableAppointmentBlock
            key={item.cluster.lead.id}
            id={item.cluster.lead.id}
            guestName={item.cluster.lead.guestName}
            serviceName={item.cluster.serviceLabel}
            timeLabel={item.timeLabel}
            status={item.cluster.status}
            visitChip={item.visitChip}
            spineTop={item.spineTop}
            spineBottom={item.spineBottom}
            paletteStatus={item.paletteStatus}
            // One service of a visit drags and resizes on its own (web #187).
            draggable={MOVABLE_STATUSES.has(item.cluster.status)}
            segmentIds={item.conflictIds}
            clientArrivedAt={item.cluster.lead.client_arrived_at}
            staffAttendanceConfirmedAt={item.cluster.lead.staff_attendance_confirmed_at}
            guestAttendanceConfirmedAt={item.cluster.lead.guest_attendance_confirmed_at}
            waitingForCard={item.cluster.waitingForCard}
            top={item.top}
            height={item.height}
            laneWidthPx={laneWidthPx}
            laneIndex={item.laneIndex}
            laneCount={item.laneCount}
            nested={item.nestedInKey != null}
            nestDepth={item.nestDepth}
            pieces={item.pieces}
            segments={item.segments}
            freeTaps={item.freeTaps}
            // A tap on the bar's free time books someone else in on this
            // column, the same gesture as tapping empty grid (web #185).
            onFreePress={(minute) => onEmptyPress(column.calendarId, minutesToTime(minute))}
            bufferBand={item.bufferBand}
            contentInset={item.contentInset}
            pxPerMinute={pxPerMinute}
            startTime={item.cluster.lead.startTime}
            durationMinutes={item.durationMinutes}
            onPress={onBlockPress}
            onStatusChange={handleBarStatusChange}
            onArrivalToggle={handleBarArrivalToggle}
            complianceFlag={item.cluster.ids
              .map((id) => complianceFlags?.[id])
              .find((flag) => flag != null)}
            actionPending={item.cluster.ids.some((id) => pendingActionIds?.has(id) === true)}
            onDragReschedule={onDragReschedule}
            onDragResize={onDragResize}
            onDragConflictReject={onDragConflictReject}
            onDragMoveToColumn={onDragMoveToColumn}
            onDragColumnReject={onDragColumnReject}
            crossColumnSourceIndex={columnIndex}
            crossColumnCount={columnIds.length}
            crossColumnPitch={columnPitch}
            crossColumnIds={columnIds}
            crossColumnMinIndex={moveRange.min}
            crossColumnMaxIndex={moveRange.max}
            crossColumnBlockedIndexes={blockedDropIndexes}
            liftedColumn={liftedColumn}
            dragAbsX={dragAbsX}
            autoScrollDelta={autoScrollDelta}
            busyRanges={busyRanges}
            workingRanges={workingRanges}
          />
        );
      })}
    </Animated.View>
  );
}

/** Name line plus the hours line under it. */
const HEADER_HEIGHT = 40;
/** The extra header line for a column caption (a linked calendar's venue). */
const CAPTION_HEIGHT = 14;

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: spacing.sm,
    paddingBottom: spacing['3xl'] + spacing.xl,
  },
  embeddedContent: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  row: {
    flexDirection: 'row',
  },
  gutter: {
    width: TIME_GUTTER_WIDTH,
  },
  /** The corner above the hour labels; height is the header row's resolved height. */
  gutterCorner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  gutterLabel: {
    position: 'absolute',
    right: spacing.sm,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  /** :15, :30 and :45: smaller and lighter than the hour, so hours still lead. */
  subHourLabel: {
    fontSize: 10,
    lineHeight: 12,
    opacity: 0.8,
  },
  headerRow: {
    flexDirection: 'row',
    // height is set on the element: HEADER_HEIGHT, plus a caption line if any.
  },
  headerCaption: {
    fontSize: 10,
    lineHeight: CAPTION_HEIGHT,
    opacity: 0.85,
    maxWidth: '100%',
  },
  headerHours: {
    fontSize: 11,
    lineHeight: 14,
    fontVariant: ['tabular-nums'],
    maxWidth: '100%',
  },
  headerCell: {
    // width is set dynamically (fill-to-width) on the element.
    marginRight: COLUMN_GAP,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerName: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    maxWidth: '100%',
    paddingHorizontal: spacing.xs,
  },
  headerNameText: {
    flexShrink: 1,
  },
  hourRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    // top and height are set on the element (an hour's span at the scale).
  },
  hourLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  hourBand: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  halfHourLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  /** Fainter than the half hour, so the eye still counts in half hours. */
  quarterHourLine: {
    opacity: 0.55,
  },
  nowLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    zIndex: 20,
  },
  columnsRow: {
    flexDirection: 'row',
  },
  column: {
    // width is set dynamically (fill-to-width) on the element.
    marginRight: COLUMN_GAP,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  blockWrap: {
    position: 'absolute',
    paddingHorizontal: 1,
  },
  /**
   * A closure band fills its span exactly and carries no border by default, so
   * abutting bands (closed → on leave → closed) read as one continuous state
   * rather than a stack of boxes.
   */
  closureBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xs,
    paddingTop: 1,
    overflow: 'hidden',
  },
  overlay: {
    position: 'absolute',
    left: spacing.xs,
    right: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    justifyContent: 'center',
  },
  blockLabel: {
    fontWeight: '700',
  },
  session: {
    position: 'absolute',
    left: spacing.xs,
    right: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    justifyContent: 'center',
  },
  scheduleBlock: {
    position: 'absolute',
    left: spacing.xs,
    right: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    // Heavier left edge = the accent bar (matches the day grid's session bar).
    borderLeftWidth: 3,
    overflow: 'hidden',
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    justifyContent: 'center',
  },
});
