/**
 * WeekGrid
 *
 * A 7-day week view for ONE calendar/practitioner: a shared time gutter on the
 * left and seven day columns fitted to the screen width, so the whole week's
 * shape is visible at a glance (web-parity week diary, adapted for phone width).
 *
 * Read-only like the multi-calendar day view — tapping a booking opens its
 * detail, tapping a day header jumps to that day's full Day view (where the
 * on-block quick actions and hold-drag editing live), and tapping an empty slot
 * starts a booking on that day. Keeping the dense week overview gesture-free
 * keeps it fast and legible.
 */

import { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  computeBlockHeights,
  computeGridBounds,
  computeLaneLayouts,
  computeRangeHeights,
  hourLabel,
  minutesToTime,
  PX_PER_MINUTE,
  TAP_SNAP_MINUTES,
  timeToMinutes,
  type GridWindowOverride,
  type LaneInput,
} from '@/components/calendar/grid-layout';
import type { CalendarTimeBlock } from '@/components/calendar/CalendarDayGrid';
import { VisitChip } from '@/components/calendar/AppointmentBlock';
import { IconButton } from '@/components/ui/IconButton';
import { FixedTextScale, Text } from '@/components/ui/Text';
import { bookingCalendarBlockPalette } from '@/lib/booking/booking-status-visual';
import {
  clusterCalendarBookings,
  type CalendarBookingCluster,
} from '@/lib/calendar/cluster-bookings';
import { venueClosedRanges, type VenueDayHours } from '@/lib/calendar/venue-closures';
import { visitChipLabel, type VisitPosition } from '@/lib/calendar/visit-siblings';
import { closureBandLook, manualBlockLook } from '@/components/calendar/closure-band';
import {
  clampClosureBlocksToWindow,
  isScheduleClosureBlockType,
  partitionClosureBands,
  type LinkedClosureSource,
} from '@/lib/calendar/schedule-closures';
import { hexToRgba } from '@/lib/color';
import { fonts, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type {
  CalendarGridBooking,
  CalendarGridSession,
  CalendarGridWorkingHours,
} from '@/types/calendar-grid';
import type { CalendarScheduleBlock } from '@/types/schedule-blocks';

const GUTTER_WIDTH = 38;
const HEADER_HEIGHT = 46;
/** Gap below the sticky header so the first hour label/line isn't tucked under it. */
const GRID_TOP_PAD = 8;
const SESSION_ACCENT = '#6366F1';
const DEFAULT_DURATION_MINUTES = 30;
/** Week bars have no buttons, so they can be much shorter than day bars —
 *  a small floor keeps a tiny booking tappable without inflating the week. */
const WEEK_MIN_BLOCK_HEIGHT = 18;

/** One day's data for a single calendar, plus its display labels. */
export type WeekDayColumn = {
  /** YYYY-MM-DD */
  date: string;
  /** Short weekday, e.g. "Mon". */
  weekdayLabel: string;
  /** Day-of-month, e.g. "16". */
  dayNumber: string;
  isToday: boolean;
  isWeekend: boolean;
  workingHours: CalendarGridWorkingHours[];
  bookings: CalendarGridBooking[];
  sessions: CalendarGridSession[];
  /** Class/event/resource blocks (schedule feed) for this day's calendar. */
  scheduleBlocks: CalendarScheduleBlock[];
  /**
   * Non-bookable "busy" overlays for this day — e.g. a `time_only` linked
   * venue's redacted bookings, which carry no detail to show as a bar. Optional:
   * the primary venue's week omits it (breaks/blocks live in the Day view).
   */
  timeBlocks?: CalendarTimeBlock[];
  /** Time someone blocked by hand on this day (web parity: the Week view shows them too). */
  manualBlocks?: CalendarTimeBlock[];
  /** Venue open/closed state for this day → "Closed" shading. */
  venueHours: VenueDayHours;
  /**
   * Set on a linked venue's week: where its closed minutes come from
   * (`linkedColumnClosureInputs`), so every stripe is typed as a linked one and
   * stays a wall. Omitted for the venue's own calendars.
   */
  linkedClosures?: LinkedClosureSource;
};

type WeekGridProps = {
  /** Seven days, Monday→Sunday, for the selected calendar. */
  days: WeekDayColumn[];
  /**
   * User's visible-window override (web parity: From/Until). Widens the shared
   * time scale to the pinned window without clipping any booking outside it.
   */
  windowOverride?: GridWindowOverride | null;
  /** Minutes-since-midnight for the now-line, or null when today isn't in view. */
  nowMinutes: number | null;
  onBlockPress: (bookingId: string) => void;
  /** Empty-slot tap — carries the column's date and the snapped time. */
  onEmptyPress: (date: string, time: string) => void;
  /** Tap a manual block — carries the column's date and the block's id. */
  onManualBlockPress?: (date: string, blockId: string) => void;
  /** Tap a day header to open that day in the Day view. */
  onDayPress: (date: string) => void;
  /** The calendar whose week this is; names its "unavailable" stripes. */
  calendarName?: string;
  /**
   * The clock button in the corner where the day headers meet the time column
   * (web: the toolbar's "Amend hours", offered in every view mode).
   */
  onAmendHours?: () => void;
  /** Extra minute ranges the week must span (the roster's hours, web parity). */
  boundsRanges?: { start: number; end: number }[];
  refreshing?: boolean;
  onRefresh?: () => void;
  /**
   * Where each booking stands in its visit, counted over every row the diary
   * holds for the week (split-visit plan G15): the week view wears the same
   * "1/2" chip as the day view, including for a service whose siblings are on
   * another calendar.
   */
  visitPositions?: Map<string, VisitPosition>;
};

type PositionedBooking = {
  /** One visit — see `clusterCalendarBookings`. */
  cluster: CalendarBookingCluster;
  top: number;
  height: number;
  laneIndex: number;
  laneCount: number;
};

/**
 * Lay out one day's VISITS into lanes on TRUE minute ranges (web lane model).
 * Bookings sharing a group id become one bar spanning the whole visit, so a
 * multi-service appointment stops looking like several back-to-back ones.
 */
function positionBookings(
  bookings: CalendarGridBooking[],
  gridStartMin: number,
  visitPositions?: Map<string, VisitPosition>,
): PositionedBooking[] {
  const raw = clusterCalendarBookings(
    bookings.map((booking) => {
      const start = timeToMinutes(booking.startTime);
      let end = booking.endTime ? timeToMinutes(booking.endTime) : start + DEFAULT_DURATION_MINUTES;
      if (end <= start) end = start + DEFAULT_DURATION_MINUTES;
      return { booking, start, end };
    }),
    visitPositions,
  );
  const laneInputs: LaneInput[] = raw.map(({ lead, start, end }) => ({
    id: lead.id,
    top: (start - gridStartMin) * PX_PER_MINUTE,
    bottom: (end - gridStartMin) * PX_PER_MINUTE,
  }));
  const lanes = computeLaneLayouts(laneInputs);
  const heights = computeBlockHeights(
    laneInputs.map((input) => ({ ...input, laneIndex: lanes.get(input.id)?.laneIndex ?? 0 })),
    WEEK_MIN_BLOCK_HEIGHT,
  );
  return raw.map((cluster) => {
    const { lead, start, end } = cluster;
    const lane = lanes.get(lead.id) ?? { laneIndex: 0, laneCount: 1 };
    return {
      cluster,
      top: (start - gridStartMin) * PX_PER_MINUTE,
      height: heights.get(lead.id) ?? (end - start) * PX_PER_MINUTE,
      laneIndex: lane.laneIndex,
      laneCount: lane.laneCount,
    };
  });
}

export function WeekGrid({
  days,
  windowOverride,
  nowMinutes,
  onBlockPress,
  onEmptyPress,
  onManualBlockPress,
  onDayPress,
  calendarName,
  onAmendHours,
  boundsRanges,
  refreshing = false,
  onRefresh,
  visitPositions,
}: WeekGridProps) {
  const { colors } = useTheme();

  // One shared time scale across all seven columns so the gutter, hour lines
  // and now-line line up across the week.
  const { startHour, endHour, totalHeight, gridStartMin } = useMemo(() => {
    const ranges: { start: number; end: number }[] = [];
    for (const day of days) {
      for (const wh of day.workingHours) {
        ranges.push({ start: timeToMinutes(wh.start), end: timeToMinutes(wh.end) });
      }
      // The widest of the venue's hours and the calendar's (web 2026-09-10).
      if (day.venueHours.kind === 'open') {
        for (const period of day.venueHours.periods) {
          ranges.push({ start: period.start, end: period.end });
        }
      }
      for (const b of day.bookings) {
        const start = timeToMinutes(b.startTime);
        const end = b.endTime ? timeToMinutes(b.endTime) : start + DEFAULT_DURATION_MINUTES;
        ranges.push({ start, end: Math.max(end, start + DEFAULT_DURATION_MINUTES) });
      }
      for (const s of day.sessions) {
        ranges.push({ start: timeToMinutes(s.startTime), end: timeToMinutes(s.endTime) });
      }
      for (const sb of day.scheduleBlocks) {
        ranges.push({ start: timeToMinutes(sb.startTime), end: timeToMinutes(sb.endTime) });
      }
      for (const tb of day.timeBlocks ?? []) {
        // Closure bands are drawn in the week but must not define its hours: a
        // full-day band runs 00:00–23:59 and would stretch every column.
        if (isScheduleClosureBlockType(tb.blockType)) continue;
        const start = timeToMinutes(tb.start);
        const end = timeToMinutes(tb.end);
        if (end > start) ranges.push({ start, end });
      }
      for (const mb of day.manualBlocks ?? []) {
        const start = timeToMinutes(mb.start);
        const end = timeToMinutes(mb.end);
        if (end > start) ranges.push({ start, end });
      }
    }
    // The roster's hours across the week (web parity), so the scale does not
    // change with the calendar being viewed.
    for (const r of boundsRanges ?? []) ranges.push({ start: r.start, end: r.end });
    const bounds = computeGridBounds(ranges, windowOverride);
    return {
      startHour: bounds.startHour,
      endHour: bounds.endHour,
      totalHeight: (bounds.endHour - bounds.startHour) * 60 * PX_PER_MINUTE,
      gridStartMin: bounds.startHour * 60,
    };
  }, [days, windowOverride, boundsRanges]);

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i),
    [startHour, endHour],
  );

  return (
    // The week grid is fixed-size layout: its text keeps the 130% cap (AX-8).
    <FixedTextScale>
    <View style={styles.root}>
      {/* Day headers — a FIXED row ABOVE the scroll (always visible). Kept OUT of
          the ScrollView: a sticky header doesn't inherit the ScrollView's width,
          which collapsed its flex-1 day cells into a thin vertical column. As a
          normal flex child of the column it spreads across the full width. */}
      <View
        style={[styles.headerRow, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        {/* The corner where the day headers meet the time column: the clock
            button, in the same place as on the day grid. */}
        <View style={styles.headerGutter}>
          {onAmendHours ? (
            <IconButton
              icon={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
              accessibilityLabel="Amend hours"
              variant="bordered"
              size={30}
              iconSize={16}
              onPress={onAmendHours}
            />
          ) : null}
        </View>
        {days.map((d) => (
          <Pressable
            key={d.date}
            onPress={() => onDayPress(d.date)}
            accessibilityRole="button"
            accessibilityLabel={`${d.weekdayLabel} ${d.dayNumber}${d.isToday ? ', today' : ''}, open day view`}
            style={({ pressed }) => [styles.headerCell, { opacity: pressed ? 0.6 : 1 }]}>
            <Text variant="caption" color={d.isToday ? colors.brand : colors.textMuted}>
              {d.weekdayLabel}
            </Text>
            <View style={[styles.dayNumCircle, d.isToday ? { backgroundColor: colors.brand } : null]}>
              <Text
                variant="bodySmall"
                color={d.isToday ? colors.onBrand : d.isWeekend ? colors.textMuted : colors.text}>
                {d.dayNumber}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>

      <ScrollView
        style={styles.scroll}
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
        <View style={styles.bodyRow}>
        {/* Time gutter */}
        <View style={[styles.gutter, { height: totalHeight }]}>
          {hours.map((hour) => (
            <Text
              key={hour}
              variant="caption"
              tone="muted"
              style={[styles.gutterLabel, { top: (hour - startHour) * 60 * PX_PER_MINUTE - 7 }]}>
              {hourLabel(hour)}
            </Text>
          ))}
        </View>

        {/* Columns band with shared hour lines */}
        <View style={[styles.columnsArea, { height: totalHeight }]}>
          {/* Subtle alternating hour bands (matches the day grid) for legibility. */}
          {hours.slice(0, -1).map((hour, i) =>
            i % 2 === 1 ? (
              <View
                key={`band-${hour}`}
                pointerEvents="none"
                style={[
                  styles.hourBand,
                  { top: (hour - startHour) * 60 * PX_PER_MINUTE, backgroundColor: colors.text },
                ]}
              />
            ) : null,
          )}
          {hours.map((hour) => (
            <View
              key={hour}
              pointerEvents="none"
              style={[
                styles.hourLine,
                // One step darker (web #185), as the day grids.
                { top: (hour - startHour) * 60 * PX_PER_MINUTE, backgroundColor: colors.borderStrong },
              ]}
            />
          ))}
          <View style={styles.columnsRow}>
            {days.map((d) => (
              <WeekDayCol
                key={d.date}
                day={d}
                gridStartMin={gridStartMin}
                startHour={startHour}
                endHour={endHour}
                nowMinutes={nowMinutes}
                calendarName={calendarName}
                onBlockPress={onBlockPress}
                onEmptyPress={onEmptyPress}
                onManualBlockPress={onManualBlockPress}
                visitPositions={visitPositions}
              />
            ))}
          </View>
        </View>
      </View>
    </ScrollView>
    </View>
    </FixedTextScale>
  );
}

/** One day's column — bookings, sessions, and the now-line on today. */
function WeekDayCol({
  day,
  gridStartMin,
  startHour,
  endHour,
  nowMinutes,
  calendarName,
  onBlockPress,
  onEmptyPress,
  onManualBlockPress,
  visitPositions,
}: {
  day: WeekDayColumn;
  gridStartMin: number;
  startHour: number;
  endHour: number;
  nowMinutes: number | null;
  calendarName?: string;
  onBlockPress: (bookingId: string) => void;
  onEmptyPress: (date: string, time: string) => void;
  onManualBlockPress?: (date: string, blockId: string) => void;
  visitPositions?: Map<string, VisitPosition>;
}) {
  const { colors, isDark } = useTheme();

  const positioned = useMemo(
    () => positionBookings(day.bookings, gridStartMin, visitPositions),
    [day.bookings, gridStartMin, visitPositions],
  );

  const sessions = useMemo(() => {
    const raw = day.sessions.map((session) => ({
      session,
      start: timeToMinutes(session.startTime),
      end: timeToMinutes(session.endTime),
    }));
    const heights = computeRangeHeights(
      raw.map(({ session, start, end }) => ({ id: session.id, start, end })),
      gridStartMin,
      PX_PER_MINUTE,
      WEEK_MIN_BLOCK_HEIGHT,
    );
    return raw
      .map(({ session, start, end }) => ({
        session,
        top: (start - gridStartMin) * PX_PER_MINUTE,
        height: heights.get(session.id) ?? (end - start) * PX_PER_MINUTE,
      }))
      .filter((s) => s.height > 0);
  }, [day.sessions, gridStartMin]);

  const scheduleBlocks = useMemo(() => {
    const raw = day.scheduleBlocks.map((block) => ({
      block,
      start: timeToMinutes(block.startTime),
      end: timeToMinutes(block.endTime),
    }));
    const heights = computeRangeHeights(
      raw.map(({ block, start, end }) => ({ id: block.id, start, end })),
      gridStartMin,
      PX_PER_MINUTE,
      WEEK_MIN_BLOCK_HEIGHT,
    );
    return raw
      .map(({ block, start, end }) => ({
        block,
        top: (start - gridStartMin) * PX_PER_MINUTE,
        height: heights.get(block.id) ?? (end - start) * PX_PER_MINUTE,
      }))
      .filter((s) => s.height > 0);
  }, [day.scheduleBlocks, gridStartMin]);

  // One explanation per minute (web 2026-09-10): the venue's closed minutes
  // and the calendar's own are partitioned into venue-only, calendar-only and
  // both, so the week reads the same as the day.
  const busyBlocks = useMemo(() => {
    const raw = partitionClosureBands<CalendarTimeBlock>({
      venueClosed: venueClosedRanges(day.venueHours, startHour * 60, endHour * 60),
      entries: clampClosureBlocksToWindow(
        (day.timeBlocks ?? [])
          .map((block) => ({
            block,
            start: timeToMinutes(block.start),
            end: timeToMinutes(block.end),
          }))
          .filter(({ start, end }) => end > start),
        startHour * 60,
        endHour * 60,
      ),
      columnName: calendarName,
      linked: day.linkedClosures,
      keyPrefix: day.date,
    });
    const heights = computeRangeHeights(
      raw.map(({ block, start, end }) => ({ id: block.id, start, end })),
      gridStartMin,
      PX_PER_MINUTE,
      WEEK_MIN_BLOCK_HEIGHT,
    );
    return raw.map(({ block, start, end }) => ({
      block,
      top: (start - gridStartMin) * PX_PER_MINUTE,
      height: heights.get(block.id) ?? (end - start) * PX_PER_MINUTE,
    }));
  }, [day.timeBlocks, day.venueHours, day.date, day.linkedClosures, calendarName, gridStartMin, startHour, endHour]);

  const manualBlocks = useMemo(() => {
    const raw = (day.manualBlocks ?? [])
      .map((block) => ({ block, start: timeToMinutes(block.start), end: timeToMinutes(block.end) }))
      .filter(({ start, end }) => end > start);
    const heights = computeRangeHeights(
      raw.map(({ block, start, end }) => ({ id: block.id, start, end })),
      gridStartMin,
      PX_PER_MINUTE,
      WEEK_MIN_BLOCK_HEIGHT,
    );
    return raw.map(({ block, start, end }) => ({
      block,
      top: (start - gridStartMin) * PX_PER_MINUTE,
      height: heights.get(block.id) ?? (end - start) * PX_PER_MINUTE,
    }));
  }, [day.manualBlocks, gridStartMin]);

  // Clamp to the visible window so an out-of-hours "now" doesn't draw a stray
  // dot/bar above or below the grid (the column has no overflow clip).
  const nowTop =
    day.isToday && nowMinutes != null && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60
      ? (nowMinutes - startHour * 60) * PX_PER_MINUTE
      : null;

  return (
    <View
      style={[
        styles.column,
        {
          borderColor: colors.border,
          backgroundColor: day.isToday ? hexToRgba(colors.brand, 0.05) : 'transparent',
        },
      ]}>
      {/* Empty-slot tap layer (blocks render above). */}
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityLabel={`Tap to add a booking on ${day.weekdayLabel} ${day.dayNumber}`}
        onPress={(event) => {
          const y = event.nativeEvent.locationY;
          const minutes = startHour * 60 + y / PX_PER_MINUTE;
          const snapped = Math.round(minutes / TAP_SNAP_MINUTES) * TAP_SNAP_MINUTES;
          // Clamp to the visible window (a tap below the last hour line must not
          // map past endHour, which minutesToTime would cap at 23:59).
          const clamped = Math.min(Math.max(snapped, startHour * 60), endHour * 60);
          onEmptyPress(day.date, minutesToTime(clamped));
        }}
      />

      {/* Closure stripes (venue closed / calendar unavailable / both / leave,
          in the web's tints) and busy time (e.g. a time_only linked venue's
          redacted bookings) — non-interactive, behind the booking layer. */}
      {busyBlocks.map(({ block, top, height }) => {
        const look = closureBandLook(block.blockType, isDark);
        return (
          <View
            key={block.id}
            pointerEvents="none"
            accessibilityLabel={block.label ?? 'Busy'}
            style={[
              styles.busy,
              {
                top,
                height,
                backgroundColor: look?.backgroundColor ?? hexToRgba(colors.text, 0.1),
                borderColor: look ? look.borderColor : colors.border,
              },
            ]}>
            {height >= WEEK_MIN_BLOCK_HEIGHT ? (
              <Text
                variant="caption"
                tone={look ? undefined : 'muted'}
                numberOfLines={1}
                style={[styles.busyLabel, look ? { color: look.labelColor } : null]}>
                {look ? block.label?.trim() || 'Closed' : 'Busy'}
              </Text>
            ) : null}
          </View>
        );
      })}

      {/* Time blocked by hand: the same solid grey as the day grid, and a tap edits it. */}
      {manualBlocks.map(({ block, top, height }) => {
        const look = manualBlockLook(isDark);
        const label = block.label?.trim() || 'Blocked';
        return (
          <Pressable
            key={block.id}
            accessibilityRole="button"
            accessibilityLabel={`${label} ${block.start} to ${block.end}, tap to edit`}
            onPress={() => onManualBlockPress?.(day.date, block.id)}
            style={[
              styles.busy,
              {
                top,
                height,
                backgroundColor: look.backgroundColor,
                borderColor: look.borderColor,
                borderLeftWidth: 2,
                borderLeftColor: look.accent,
              },
            ]}>
            {height >= WEEK_MIN_BLOCK_HEIGHT ? (
              <Text variant="caption" numberOfLines={1} style={[styles.busyLabel, { color: look.labelColor }]}>
                {label}
              </Text>
            ) : null}
          </Pressable>
        );
      })}

      {/* Class / event capacity blocks (indigo). */}
      {sessions.map(({ session, top, height }) => (
        <View
          key={session.id}
          pointerEvents="none"
          style={[
            styles.session,
            { top, height, backgroundColor: `${SESSION_ACCENT}22`, borderColor: SESSION_ACCENT },
          ]}>
          {height >= WEEK_MIN_BLOCK_HEIGHT ? (
            <Text variant="caption" numberOfLines={1} style={{ color: SESSION_ACCENT }}>
              {session.bookedCount}/{session.capacity}
            </Text>
          ) : null}
        </View>
      ))}

      {/* Class / event / resource blocks from the schedule feed — read-only,
          named, accent-coloured. Disjoint from `sessions` (different feed). */}
      {scheduleBlocks.map(({ block, top, height }) => (
        <View
          key={block.id}
          pointerEvents="none"
          accessibilityLabel={block.title}
          style={[
            styles.session,
            { top, height, backgroundColor: hexToRgba(block.accent, 0.13), borderColor: block.accent },
          ]}>
          {height >= WEEK_MIN_BLOCK_HEIGHT ? (
            <Text variant="caption" numberOfLines={1} style={[styles.scheduleName, { color: block.accent }]}>
              {block.title}
            </Text>
          ) : null}
        </View>
      ))}

      {/* Bookings. */}
      {positioned.map((item) => {
        const widthPct = 100 / item.laneCount;
        return (
          <Pressable
            key={item.cluster.lead.id}
            onPress={() => onBlockPress(item.cluster.lead.id)}
            accessibilityRole="button"
            accessibilityLabel={`${item.cluster.lead.startTime} ${item.cluster.lead.guestName}, ${item.cluster.status}`}
            hitSlop={item.height < 28 ? 4 : undefined}
            style={[
              styles.blockWrap,
              {
                top: item.top,
                height: item.height,
                left: `${item.laneIndex * widthPct}%`,
                width: `${widthPct}%`,
              },
            ]}>
            <WeekBlock
              booking={item.cluster.lead}
              height={item.height}
              visitChip={item.cluster.visit ? visitChipLabel(item.cluster.visit) : null}
            />
          </Pressable>
        );
      })}

      {/* Now-line — only on today's column, only when "now" is within the window. */}
      {nowTop != null ? (
        <View pointerEvents="none" style={[styles.nowLine, { top: nowTop }]}>
          <View style={[styles.nowDot, { backgroundColor: colors.danger }]} />
          <View style={[styles.nowBar, { backgroundColor: colors.danger }]} />
        </View>
      ) : null}
    </View>
  );
}

/** Compact, read-only booking block for the dense week column. */
function WeekBlock({
  booking,
  height,
  visitChip,
}: {
  booking: CalendarGridBooking;
  height: number;
  /** "1/2" on one service of a visit (G15), as the day view shows it. */
  visitChip?: string | null;
}) {
  const palette = bookingCalendarBlockPalette({
    status: booking.status,
    client_arrived_at: booking.client_arrived_at,
    staff_attendance_confirmed_at: booking.staff_attendance_confirmed_at,
    guest_attendance_confirmed_at: booking.guest_attendance_confirmed_at,
  });
  return (
    <View style={[styles.block, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <View style={[styles.blockAccent, { backgroundColor: palette.accent }]} />
      {/* Always label the bar (down to the 18px floor) so short bookings aren't blank. */}
      {height >= WEEK_MIN_BLOCK_HEIGHT ? (
        <View style={styles.blockBody}>
          <View style={styles.blockNameRow}>
            {visitChip ? <VisitChip label={visitChip} color={palette.text} /> : null}
            <Text numberOfLines={1} style={[styles.blockName, styles.blockNameText, { color: palette.text }]}>
              {booking.guestName}
            </Text>
          </View>
          {height >= 40 ? (
            <Text numberOfLines={1} style={[styles.blockTime, { color: hexToRgba(palette.text, 0.8) }]}>
              {booking.startTime.slice(0, 5)}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  // The body ScrollView fills the remaining height under the fixed header row.
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: spacing['3xl'] + spacing.xl,
  },
  headerRow: {
    flexDirection: 'row',
    height: HEADER_HEIGHT,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerGutter: {
    width: GUTTER_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingVertical: spacing.xs,
  },
  dayNumCircle: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 4,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyRow: {
    flexDirection: 'row',
    marginTop: GRID_TOP_PAD,
  },
  gutter: {
    width: GUTTER_WIDTH,
  },
  gutterLabel: {
    position: 'absolute',
    right: 4,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    fontSize: 10,
  },
  columnsArea: {
    flex: 1,
  },
  hourLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  hourBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 60 * PX_PER_MINUTE,
    opacity: 0.045,
  },
  columnsRow: {
    flexDirection: 'row',
    flex: 1,
  },
  column: {
    flex: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  busy: {
    position: 'absolute',
    left: 1,
    right: 1,
    borderRadius: 3,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingHorizontal: 2,
    justifyContent: 'center',
  },
  busyLabel: {
    fontSize: 9,
    lineHeight: 12,
  },
  session: {
    position: 'absolute',
    left: 1,
    right: 1,
    borderRadius: 3,
    borderLeftWidth: 2,
    overflow: 'hidden',
    paddingHorizontal: 2,
    justifyContent: 'center',
  },
  scheduleName: {
    fontSize: 9,
    lineHeight: 12,
  },
  blockWrap: {
    position: 'absolute',
    paddingHorizontal: 1,
  },
  block: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  blockAccent: {
    width: 3,
  },
  blockBody: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 3,
    paddingVertical: 1,
  },
  blockNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  blockNameText: {
    flexShrink: 1,
  },
  blockName: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    lineHeight: 13,
  },
  blockTime: {
    fontFamily: fonts.regular,
    fontSize: 9,
    lineHeight: 12,
    fontVariant: ['tabular-nums'],
  },
  nowLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 20,
  },
  nowDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  nowBar: {
    flex: 1,
    height: 1.5,
  },
});
