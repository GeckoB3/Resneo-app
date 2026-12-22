/**
 * WorkingHoursEditor — the standard weekly working hours of one calendar.
 *
 * The seven weekday rows come from {@link WeeklyHoursFields} (shared with the
 * schedule-change form, so a planned week edits exactly like the standard
 * week). Saves the FULL set of ranges per open day via usePatchPractitioner
 * (PATCH /api/venue/practitioners), with the 409 "save anyway" flow.
 *
 * Two homes: inline on the Availability tab of the Availability screen (the
 * web's home for it, `inline`), or in a fill Sheet (its own scroll, a Cancel
 * button and the standard sheet inset).
 *
 * Web parity: `AppointmentAvailabilitySettings.tsx` "Availability" tab,
 * `WorkingHoursEditor` + `saveWorkingHours`.
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  WeeklyHoursFields,
  hoursFromWeekState,
  weekStateFromHours,
  type WeekState,
} from '@/components/availability/WeeklyHoursFields';
import { HoursMismatchAdvice } from '@/components/availability/HoursMismatchAdvice';
import { Button } from '@/components/ui/Button';
import { ConfirmPanel } from '@/components/ui/ConfirmPanel';
import { Text } from '@/components/ui/Text';
import { ApiError, isRequiresConfirmationBody } from '@/lib/api/client';
import {
  describeCalendarWeeklyMismatch,
  weeklyCalendarHoursOutsideVenue,
} from '@/lib/calendar/hours-mismatch';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { usePatchPractitioner } from '@/lib/queries/useAvailabilityManage';
import { useToast } from '@/providers/ToastProvider';
import { spacing, radius } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { WorkingHoursMap } from '@/types/availability-manage';
import type { OpeningHours } from '@/types/venue';

/** What a staff member reads on a colleague's calendar (web `readOnlyHint`). */
export const WORKING_HOURS_READ_ONLY_HINT =
  'View only - this calendar is not linked to your account. You can edit working hours on calendars you manage, or ask an admin.';

type Props = {
  practitionerId: string;
  practitionerName: string;
  currentWorkingHours?: WorkingHoursMap;
  /**
   * The venue's weekly opening hours, shown as read-only context beside each
   * day. Taken as a prop rather than read from `VenueProvider` so this stays
   * renderable on its own; the caller already holds the bootstrap.
   */
  venueOpeningHours?: OpeningHours | null;
  /**
   * Rendered inside a scrolling tab rather than a Sheet: no scroll of its own,
   * no heading, no Cancel, no inset, and the web's button label.
   */
  inline?: boolean;
  /** The viewer may look but not change (a colleague's calendar). */
  readOnly?: boolean;
  readOnlyHint?: string;
  /**
   * Where the "these hours fall outside business hours" advice goes. The host
   * keeps it (web: a page-level card), so the refetch after a save — which
   * remounts this editor, since its key carries the hours — cannot wipe it.
   * Without the prop the editor keeps its own inline card, or toasts in a Sheet.
   */
  onAdvice?: (message: string | null) => void;
  /** The hours as saved, for a host that offers what to do about them itself, in place of the advice. */
  onSaved?: (hours: WorkingHoursMap) => void;
  /** Called after a successful save; the Sheet host closes on it. */
  onClose?: () => void;
};

export function WorkingHoursEditor({
  practitionerId,
  practitionerName,
  currentWorkingHours,
  venueOpeningHours,
  inline = false,
  readOnly = false,
  readOnlyHint,
  onAdvice,
  onSaved,
  onClose,
}: Props) {
  const { colors } = useTheme();
  const toast = useToast();
  const patchPractitioner = usePatchPractitioner();

  const [days, setDays] = useState<WeekState>(() => weekStateFromHours(currentWorkingHours));

  // "Save anyway?" — narrowing this calendar's hours can orphan upcoming
  // bookings; the route replies 409 `{ requires_confirmation, message }`. We
  // keep the validated payload so the confirm can re-save with `acknowledge`.
  const [ackConfirm, setAckConfirm] = useState<{ message: string; payload: WorkingHoursMap } | null>(
    null,
  );
  /**
   * Standing advice after a save that leaves these hours outside business
   * hours (web 2026-09-10): the save went through, but guests cannot book
   * those hours until the business hours widen too. Inline it stays until
   * dismissed or the next save; a Sheet closes on save, so it goes by toast.
   */
  const [advice, setAdvice] = useState<string | null>(null);

  function adviseOn(saved: WorkingHoursMap) {
    if (onSaved) return onSaved(saved);
    const text = describeCalendarWeeklyMismatch(
      practitionerName,
      weeklyCalendarHoursOutsideVenue(saved, venueOpeningHours),
    );
    if (onAdvice) onAdvice(text);
    else if (inline) setAdvice(text);
    else if (text) toast.info(text);
  }

  async function handleSave() {
    if (readOnly) return;
    const built = hoursFromWeekState(days, 'empty');
    if (!built.ok) {
      toast.error(built.error);
      return;
    }
    const workingHours = built.hours;
    try {
      await patchPractitioner.mutateAsync({ id: practitionerId, working_hours: workingHours });
      hapticSuccess();
      onClose?.();
      toast.success('Working hours saved.');
      adviseOn(workingHours);
    } catch (e) {
      // 409 with requires_confirmation → ask, then re-save acknowledged.
      if (e instanceof ApiError && e.status === 409 && isRequiresConfirmationBody(e.body)) {
        hapticWarning();
        setAckConfirm({
          message:
            e.body.message ??
            'Some upcoming bookings fall outside the new hours. Save these hours anyway?',
          payload: workingHours,
        });
        return;
      }
      hapticWarning();
      toast.error(e instanceof ApiError ? e.message : 'Could not save. Please try again.');
    }
  }

  /** User confirmed the orphan-bookings warning — re-save with the acknowledge flag. */
  async function handleConfirmAck() {
    if (!ackConfirm) return;
    try {
      await patchPractitioner.mutateAsync({
        id: practitionerId,
        working_hours: ackConfirm.payload,
        acknowledge: true,
      });
      setAckConfirm(null);
      hapticSuccess();
      onClose?.();
      toast.success('Working hours saved.');
      adviseOn(ackConfirm.payload);
    } catch (e) {
      setAckConfirm(null);
      hapticWarning();
      toast.error(e instanceof ApiError ? e.message : 'Could not save. Please try again.');
    }
  }

  const fields = (
    <WeeklyHoursFields
      value={days}
      onChange={setDays}
      venueOpeningHours={venueOpeningHours}
      disabled={readOnly || patchPractitioner.isPending || ackConfirm != null}
    />
  );

  return (
    <View style={inline ? styles.inlineRoot : styles.root}>
      {!inline ? (
        <>
          <Text variant="overline" tone="muted">
            Working hours for {practitionerName}
          </Text>

          <View
            style={[
              styles.infoNote,
              { backgroundColor: colors.brandSubtle, borderColor: colors.brandBorder },
            ]}>
            <Text variant="caption" tone="secondary" style={styles.infoText}>
              These hours are when this calendar can take bookings, but a time is only bookable
              where it also falls within your business hours. To open bookings earlier
              or later, widen your business hours under More, Business hours as well.
            </Text>
          </View>
        </>
      ) : null}

      <HoursMismatchAdvice
        message={advice}
        actionLabel="Open business hours"
        actionHref="/manage/hours"
        onDismiss={() => setAdvice(null)}
      />

      {inline ? (
        <View style={styles.list}>{fields}</View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
          {fields}
        </ScrollView>
      )}

      {/* "Save anyway?" — orphan-bookings confirmation (409 requires_confirmation).
          A step of THIS editor, in place of its actions: a second Sheet over the
          hours Sheet never presents on iOS (`ios-no-stacked-modals`), which is
          how "changed several calendars' hours, nothing saved" happened. */}
      {readOnly ? (
        <Text variant="bodySmall" tone="muted">
          {readOnlyHint ?? "You can't edit working hours for this calendar."}
        </Text>
      ) : ackConfirm ? (
        <ConfirmPanel
          title="Save these hours anyway?"
          message={ackConfirm.message}
          confirmLabel="Save anyway"
          loading={patchPractitioner.isPending}
          onConfirm={() => void handleConfirmAck()}
          onCancel={() => {
            if (!patchPractitioner.isPending) setAckConfirm(null);
          }}
        />
      ) : inline ? (
        <View style={styles.actions}>
          <Button
            label="Save Working Hours"
            loading={patchPractitioner.isPending}
            onPress={() => void handleSave()}
          />
        </View>
      ) : (
        <View style={styles.actions}>
          <Button label="Cancel" variant="secondary" style={styles.flex1} onPress={onClose} />
          <Button
            label="Save hours"
            style={styles.flex1}
            loading={patchPractitioner.isPending}
            onPress={() => void handleSave()}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: spacing.md,
    // `fill` Sheets supply no horizontal padding (they delegate it to the
    // child), so pad the editor itself to match the standard sheet inset.
    paddingHorizontal: spacing.lg,
  },
  inlineRoot: {
    gap: spacing.md,
  },
  infoNote: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  infoText: {
    lineHeight: 18,
  },
  list: {
    gap: 0,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingTop: spacing.sm,
  },
  flex1: { flex: 1 },
});
