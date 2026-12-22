import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';

import { minutesToTime, timeToMinutes } from '@/components/calendar/grid-layout';
import { RescheduleFreeTimes, type RescheduleFreeTimesFor } from '@/components/calendar/RescheduleFreeTimes';
import { RescheduleNotifyStep } from '@/components/calendar/RescheduleNotifyStep';
import { useRescheduleNotice } from '@/components/calendar/useRescheduleNotice';
import { Button } from '@/components/ui/Button';
import { DatePickerField } from '@/components/ui/DatePickerField';
import { Sheet } from '@/components/ui/Sheet';
import { Stepper } from '@/components/ui/Stepper';
import { Text } from '@/components/ui/Text';
import { TimePickerField } from '@/components/ui/TimePickerField';
import { ApiError, complianceBlockMessage } from '@/lib/api/client';
import {
  visitLengthFloorMinutes,
  type VisitEditTarget,
} from '@/lib/booking/appointment-visit';
import { MIN_CORE_DURATION_MINUTES } from '@/lib/booking/booking-core-duration';
import { guestNotifyPlanForChange } from '@/lib/booking/modification-notify';
import { visitOverlapRefusal } from '@/lib/booking/visit-overlaps';
import { visitScheduleRequest } from '@/lib/booking/visit-schedule-request';
import { expectedVisitVersionsField, isStaleBookingError } from '@/lib/booking/stale-booking';
import { StaleBookingNotice } from '@/components/bookings/StaleBookingNotice';
import { formatDayHeading } from '@/lib/dates/venue-dates';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { useRescheduleBooking } from '@/lib/queries/useBookingMutations';
import { useVisitSchedule } from '@/lib/queries/useVisitMutations';
import { useMoveWholeVisit, useMoveWholeVisitOption } from '@/lib/queries/useMoveWholeVisit';
import { useVisitPartnerLines } from '@/lib/queries/useVisitPartnerLines';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import { serviceWithPersonAt } from '@/lib/venue/member-label';

export type RescheduleTarget = {
  id: string;
  guestName: string;
  /** Current date (YYYY-MM-DD) and time (HH:mm[:ss]). */
  date: string;
  time: string;
  /** Current length in minutes; null/undefined hides the duration stepper. */
  durationMinutes?: number | null;
  /**
   * An appointment: a move sends the booking's end so it keeps its length. The
   * server otherwise re-derives the end from the service's catalogue length,
   * which dropped add-on and custom minutes (13:00-14:05 was saved as 13:45).
   * Table bookings leave it off: the server sizes those itself, with a lower cap.
   */
  keepLength?: boolean;
  /** Original practitioner/calendar id — set only by a cross-column drag so its
   *  Undo restores the booking to its SOURCE column, not just its time. */
  practitionerId?: string | null;
  /**
   * Set when this booking is one service of a multi-service visit. The move then
   * goes through the visit endpoint and carries every service with it: PATCHing
   * this row alone took the visit's head away and left its tail behind.
   */
  visit?: VisitEditTarget | null;
  /**
   * A visit across businesses (web split-visit plan 7.5): the other businesses' services are named,
   * and staff who may write every part can move them all together.
   */
  linkedVisitId?: string | null;
  /**
   * The booking's `updated_at` when the sheet opened (the target is set once, at open). The move
   * sends it back and the server refuses it (412 `stale_booking`) when someone changed the booking
   * since (web QA X-F2). Absent (the calendar's drag): nothing is sent.
   */
  updatedAt?: string | null;
  /**
   * What the free times are asked for, or null where one list cannot answer: a table, a visit over
   * several people or days, a booking with no service or calendar left.
   */
  freeTimes?: RescheduleFreeTimesFor | null;
};

type RescheduleSheetProps = {
  target: RescheduleTarget | null;
  onClose: () => void;
  /** Fired after a change that needs no question (only the length moved), as the sheet closes. */
  onLengthChanged?: () => void;
};

// API bounds: appointments accept 5–840; table bookings cap at 300 (server-validated).
// The floor is the ONE shared floor, so a 5-minute service can actually be
// booked at its own length here, on the drag-resize and in the Modify sheet.
const MIN_DURATION_MINUTES = MIN_CORE_DURATION_MINUTES;
const MAX_DURATION_MINUTES = 14 * 60;

function formatDuration(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Bottom-sheet to move/resize a booking (long-press a calendar block). */
export function RescheduleSheet({ target, onClose, onLengthChanged }: RescheduleSheetProps) {
  const { colors } = useTheme();
  const mutation = useRescheduleBooking(target?.id ?? '');
  const visitMutation = useVisitSchedule(target?.visit?.groupBookingId);
  const visit = target?.visit ?? null;
  const linkedVisitId = target?.linkedVisitId ?? null;
  const partnerLinesByVisit = useVisitPartnerLines([linkedVisitId]);
  // Not the booking being moved: opened from a member's booking, the host's "other businesses" list
  // held that very booking ("also has Root Tint ... at 10:00" while moving that Root Tint).
  const otherBusinessLines = (linkedVisitId ? partnerLinesByVisit.get(linkedVisitId) ?? [] : []).filter(
    (l) => l.status !== 'Cancelled' && l.booking_id !== target?.id,
  );
  const moveAllOption = useMoveWholeVisitOption(target?.id, Boolean(linkedVisitId));
  const moveWholeVisit = useMoveWholeVisit(target?.id);
  const [moveAllBusinesses, setMoveAllBusinesses] = useState(false);
  const notice = useRescheduleNotice({ target, onClose, reschedule: mutation, visitSchedule: visitMutation, moveWholeVisit });
  const pending = moveWholeVisit.isPending || (visit ? visitMutation.isPending : mutation.isPending);
  /**
   * A visit's length change is its LAST service's (web #187), so the floor is
   * the visit less what that service can give up. An earlier service is changed
   * from its own booking.
   */
  const minDuration = visit
    ? visitLengthFloorMinutes(target?.durationMinutes ?? 0, visit.services)
    : MIN_DURATION_MINUTES;

  const [date, setDate] = useState('');
  const [minutes, setMinutes] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [complianceError, setComplianceError] = useState<string | null>(null);
  /** The move was refused because someone else changed the booking since the sheet opened (X-F2). */
  const [staleBooking, setStaleBooking] = useState(false);
  const [seededId, setSeededId] = useState<string | null>(null);
  /**
   * A visit move refused because it puts the client in two places (split-visit
   * plan G13, 409 `visit_overlap`): the note says where, and saving the SAME
   * move again keeps it. Keyed by the move it was refused for, so changing the
   * date, start or length asks again rather than keeping an overlap unseen.
   */
  const [visitOverlap, setVisitOverlap] = useState<{ sig: string; note: string } | null>(null);

  // Seed editable state when the target booking changes (open/swap).
  // useEffect avoids setState-during-render in Fabric/concurrent mode —
  // it ensures user edits survive parent re-renders that keep the same id.
  useEffect(() => {
    if (!target) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset seed when sheet closes
      setSeededId(null);
      return;
    }
    if (target.id === seededId) return;
    setSeededId(target.id);
    setDate(target.date);
    setMinutes(timeToMinutes(target.time));
    setDuration(target.durationMinutes ?? null);
    setError(null);
    setComplianceError(null);
    setStaleBooking(false);
    setVisitOverlap(null);
    setMoveAllBusinesses(false);
    notice.reset();
  }, [target?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const durationChanged =
    duration != null && target?.durationMinutes != null && duration !== target.durationMinutes;
  const unchanged = target
    ? date === target.date && minutesToTime(minutes) === target.time.slice(0, 5) && !durationChanged
    : true;

  // Flag a span that runs past midnight so "Ends at 00:30" isn't read as "before
  // it starts" (the booking ends the next day).
  const crossesMidnight = duration != null && minutes + duration >= 24 * 60;
  const endPreview =
    duration != null
      ? `${minutesToTime((minutes + duration) % (24 * 60))}${crossesMidnight ? ' (next day)' : ''}`
      : null;

  /** The move as it stands, for the overlap acknowledgement above. */
  const moveSig = `${date}|${minutes}|${duration ?? ''}`;
  const overlapNote = visitOverlap?.sig === moveSig ? visitOverlap.note : null;

  /** Every business's services move by the amount this start moved (7.5); a length change stays ours. */
  const movesAllBusinesses = moveAllBusinesses && moveAllOption.data?.can_move_all === true && !durationChanged;

  async function handleConfirm() {
    if (!target) return;
    setError(null);
    setComplianceError(null);
    // The start moved: hold the client's message and ask. Only the length did: nothing to tell them.
    const plan = guestNotifyPlanForChange({
      previousDate: target.date, previousTime: target.time, nextDate: date, nextTime: minutesToTime(minutes),
    });
    const noticeFlag = plan.prompt
      ? { defer_modification_guest_notification: true }
      : { skip_booking_modification_guest_notification: true };
    try {
      if (movesAllBusinesses) {
        await moveWholeVisit.mutateAsync({
          anchor_booking_id: visit?.leadBookingId ?? target.id,
          booking_date: date,
          booking_time: minutesToTime(minutes),
          expected: moveAllOption.data?.expected,
          defer_modification_guest_notification: true,
        });
      } else if (visit) {
        /**
         * One write for every service. The endpoint plans them all, checks each
         * against the availability engine and rolls back anything it already
         * wrote if one is refused, so the visit either moves whole or not at all.
         *
         * Staff are never blocked by compliance (web 2026-09-01), so neither
         * path carries an override any more; a compliance refusal here can only
         * be the helper's contract 409 and is shown as a plain refusal.
         */
        await visitMutation.mutateAsync({
          // A move alone shifts the whole visit; a length change names every
          // row and lands on the last service (web #187).
          ...visitScheduleRequest({
            services: visit.services,
            fromDate: target.date,
            fromTime: target.time,
            toDate: date,
            toTime: minutesToTime(minutes),
            fromTotalMinutes: target.durationMinutes,
            toTotalMinutes: durationChanged ? duration : target.durationMinutes,
          }),
          // Staff moving a visit by hand have decided where it goes; the same
          // posture as the single-booking path above.
          allow_outside_hours: true,
          allow_during_breaks: true,
          // Staff were told this puts the client in two places and saved again (G13).
          ...(overlapNote ? { acknowledge_visit_overlap: true } : {}),
          ...expectedVisitVersionsField(target.id, target.updatedAt),
          ...noticeFlag,
        });
      } else {
        await mutation.mutateAsync({
          date,
          time: `${minutesToTime(minutes)}:00`,
          expectedUpdatedAt: target.updatedAt ?? null,
          ...(plan.prompt ? { deferGuestNotification: true } : { skipGuestNotification: true }),
          // Only send the duration when it changed: table bookings have a lower
          // server-side cap, so an untouched duration must not be re-asserted.
          // An appointment sends its end instead, or the server would give it
          // the catalogue length and drop its add-on or custom minutes.
          ...(durationChanged
            ? { durationMinutes: duration }
            : target.keepLength && duration != null && !crossesMidnight
              ? { endTime: `${minutesToTime(minutes + duration)}:00` }
              : {}),
        });
      }
      hapticSuccess();
      if (plan.prompt) {
        notice.ask({ bookingId: target.id, durationChanged, allBusinesses: movesAllBusinesses });
        return;
      }
      onLengthChanged?.();
      onClose();
    } catch (e) {
      hapticWarning();
      if (isStaleBookingError(e)) {
        setStaleBooking(true);
        return;
      }
      // One client in two places: say where; the same move saved again keeps it.
      const overlap = visit ? visitOverlapRefusal(e) : null;
      if (overlap) {
        setVisitOverlap({ sig: moveSig, note: overlap.note });
        setError(overlap.message);
        return;
      }
      // A compliance refusal is shown as a plain refusal on both paths: staff
      // are never blocked by compliance, so there is nothing to override.
      // The visit changed since the sheet opened: read its versions again for the next try.
      if (movesAllBusinesses && e instanceof ApiError && e.status === 409) void moveAllOption.refetch();
      const compMsg = visit || movesAllBusinesses ? null : complianceBlockMessage(e);
      if (compMsg) {
        setComplianceError(compMsg);
      } else {
        setError(e instanceof ApiError ? e.message : 'Could not reschedule. Try another time.');
      }
    }
  }

  const ready = target != null && seededId === target.id;
  const asking = ready && notice.moved !== null;
  // Free times can be longer than the screen: the sheet is then tall, with its buttons pinned under
  // a body that scrolls. Without them it stays as short as its fields.
  const tall = ready && !asking && target.freeTimes != null && duration != null;

  const fields = ready ? (
    <>
        <View style={styles.headerBlock}>
          <Text variant="overline" tone="muted">
            {visit ? 'Reschedule visit' : 'Reschedule'}
          </Text>
          <Text variant="title">{target.guestName}</Text>
          <Text variant="bodySmall" tone="muted">
            Now: {formatDayHeading(target.date)} · {target.time.slice(0, 5)}
            {target.durationMinutes != null
              ? ` · ${formatDuration(target.durationMinutes)}`
              : ''}
          </Text>
          {visit ? (
            <Text variant="caption" tone="muted">
              All {visit.serviceCount} services move together:{' '}
              {visit.serviceNames.join(', ')}.
            </Text>
          ) : null}
        </View>

        {/* Date + Start are OS-native pickers (tap the value to set any
            date/time directly) — no stepping through a long range. */}
        <View style={styles.pickerRow}>
          <Text variant="label" tone="secondary">
            Date
          </Text>
          <DatePickerField value={date} onChange={setDate} accessibilityLabel="New date" />
        </View>
        <View style={styles.pickerRow}>
          <Text variant="label" tone="secondary">
            Start
          </Text>
          <TimePickerField
            value={minutes}
            onChange={setMinutes}
            accessibilityLabel="New start time"
          />
        </View>
        {target.freeTimes && duration != null && date ? (
          <RescheduleFreeTimes
            bookingId={target.id}
            visitBookingIds={visit ? visit.services.map((s) => s.bookingId) : []}
            freeTimes={target.freeTimes}
            date={date}
            durationMinutes={duration}
            minutes={minutes}
            current={target}
            onPick={setMinutes}
          />
        ) : null}
        {duration != null ? (
          <Stepper
            label={visit ? 'Visit length' : 'Duration'}
            value={formatDuration(duration)}
            onDecrement={() => setDuration((d) => Math.max(minDuration, (d ?? 0) - 1))}
            onIncrement={() =>
              setDuration((d) => Math.min(MAX_DURATION_MINUTES, (d ?? 0) + 1))
            }
          />
        ) : null}
        {endPreview ? (
          <Text variant="caption" tone="muted" style={styles.endPreview}>
            Ends at {endPreview}. Hold − / + to change duration faster.
          </Text>
        ) : null}
        {visit && durationChanged ? (
          <Text variant="caption" tone="muted" style={styles.endPreview}>
            Extra time goes on the last service; time taken off comes off the last
            service first, then the ones before it.
          </Text>
        ) : null}

        {linkedVisitId && otherBusinessLines.length > 0 ? (
          <View style={[styles.complianceBlock, { borderColor: colors.border }]} testID="move-all-businesses">
            <Text variant="caption">
              {`${target.guestName || 'The client'} also has ${otherBusinessLines
                .map((l) => `${serviceWithPersonAt(l.service_name, l.person_name, l.venue_name)} at ${l.start_time}`)
                .join(', ')}.`}
            </Text>
            {moveAllOption.data?.can_move_all ? (
              <View style={styles.pickerRow}>
                <Text variant="bodySmall" style={styles.moveAllLabel}>
                  Move every business&rsquo;s services together
                </Text>
                <Switch
                  value={moveAllBusinesses}
                  onValueChange={setMoveAllBusinesses}
                  accessibilityLabel="Move every business's services together"
                  testID="move-all-switch"
                />
              </View>
            ) : (
              <Text variant="caption" tone="muted">
                This moves your services only.
              </Text>
            )}
            {moveAllBusinesses && durationChanged ? (
              <Text variant="caption" color={colors.warning}>
                Changing the length here moves your services only.
              </Text>
            ) : null}
          </View>
        ) : null}

        {complianceError ? (
          <View
            style={[
              styles.complianceBlock,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <Text variant="bodySmall" tone="danger">
              {complianceError}
            </Text>
            <Text variant="caption" tone="muted">
              Collect the required record first, then try again.
            </Text>
          </View>
        ) : null}

        {overlapNote ? (
          <Text variant="caption" color={colors.warning} testID="visit-overlap-warning">
            {overlapNote}
          </Text>
        ) : null}

        {staleBooking ? <StaleBookingNotice bookingId={target?.id} onRefreshed={onClose} /> : null}
        {error && !(overlapNote && error === visitOverlap?.note) ? (
          <Text variant="bodySmall" tone="danger">
            {error}
          </Text>
        ) : null}
    </>
  ) : null;
  const actions = (
    <View style={styles.actions}>
      <Button label="Cancel" variant="secondary" onPress={onClose} style={styles.actionButton} />
      <Button
        label={visit ? 'Move whole visit' : 'Confirm move'}
        onPress={() => void handleConfirm()}
        loading={pending}
        disabled={unchanged}
        style={styles.actionButton}
      />
    </View>
  );

  return (
    <Sheet visible={!!target} onClose={onClose} fill={tall}>
      {asking ? (
        // The same sheet, not a second one: iOS will not show a sheet over a closing one.
        <RescheduleNotifyStep
          guestName={target.guestName || 'the client'}
          isVisit={visit !== null}
          movedTo={`${formatDayHeading(date)} · ${minutesToTime(minutes)}`}
          undoing={notice.undoing}
          onNotify={notice.notify}
          onDone={onClose}
          onUndo={() => void notice.undo()}
        />
      ) : tall ? (
        <>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.body, styles.scrollBody]}
            keyboardShouldPersistTaps="handled">
            {fields}
          </ScrollView>
          <View style={styles.footer}>{actions}</View>
        </>
      ) : ready ? (
        <View style={styles.body}>
          {fields}
          {actions}
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollBody: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.base,
  },
  footer: {
    paddingHorizontal: spacing.lg,
  },
  body: {
    gap: spacing.lg,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerBlock: {
    gap: spacing.xs,
  },
  endPreview: {
    marginTop: -spacing.md,
  },
  complianceBlock: {
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  actionButton: {
    flex: 1,
  },
  moveAllLabel: {
    flex: 1,
  },
});
