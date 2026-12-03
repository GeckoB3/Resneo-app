import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import {
  LEAVE_CLASH_COPY,
  clashWhat,
  clashWhen,
  type LeaveClash,
  type LeaveClashList,
} from '@/lib/availability/leave-clashes';
import { minTouchTarget, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Time off over appointments (DD-19), drawn inside the time-off sheet (a second modal over it is
 * dropped on iOS). `confirm`: the appointments in that time, "Save the time off anyway?", Save time
 * off and Go back. `saved`: what is still in that time after saving, each line opening the
 * appointment to move it or message the client, and Done.
 */
export function LeaveClashesPanel({
  mode,
  list,
  loading = false,
  onConfirm,
  onBack,
  onOpenBooking,
  onDone,
}: {
  mode: 'confirm' | 'saved';
  list: LeaveClashList;
  loading?: boolean;
  onConfirm: () => void;
  onBack: () => void;
  onOpenBooking: (bookingId: string) => void;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const more = Math.max(0, list.total - list.clashes.length);
  return (
    <View
      testID={`leave-clashes-${mode}`}
      style={[styles.panel, { borderColor: mode === 'confirm' ? colors.warning : colors.border, backgroundColor: colors.surface }]}>
      <Text variant="label" accessibilityRole="header">
        {mode === 'confirm' ? LEAVE_CLASH_COPY.title(list.total) : LEAVE_CLASH_COPY.saved(list.total)}
      </Text>
      {mode === 'saved' ? (
        <Text variant="bodySmall" tone="secondary">
          {LEAVE_CLASH_COPY.savedHint}
        </Text>
      ) : null}
      <View>
        {list.clashes.map((clash: LeaveClash, i) => (
          <Pressable
            key={clash.key || clash.booking_id}
            accessibilityRole="button"
            accessibilityLabel={`${clashWhen(clash)}, ${clashWhat(clash)}`}
            accessibilityHint={LEAVE_CLASH_COPY.openHint}
            onPress={() => onOpenBooking(clash.booking_id)}
            style={({ pressed }) => [
              styles.row,
              i > 0 ? { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth } : null,
              { opacity: pressed ? 0.6 : 1 },
            ]}>
            <View style={styles.rowText}>
              <Text variant="caption" tone="secondary">
                {clashWhen(clash)}
              </Text>
              <Text variant="bodySmall">{clashWhat(clash)}</Text>
            </View>
            <SymbolView
              name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
              tintColor={colors.textMuted}
              size={14}
            />
          </Pressable>
        ))}
      </View>
      {more > 0 ? (
        <Text variant="caption" tone="muted">
          {LEAVE_CLASH_COPY.more(more)}
        </Text>
      ) : null}
      {mode === 'confirm' ? (
        <>
          <Text variant="bodySmall">{LEAVE_CLASH_COPY.question}</Text>
          <View style={styles.actions}>
            <Button label={LEAVE_CLASH_COPY.back} variant="secondary" style={styles.flex1} disabled={loading} onPress={onBack} />
            <Button label={LEAVE_CLASH_COPY.save} style={styles.flex1} loading={loading} onPress={onConfirm} />
          </View>
        </>
      ) : (
        <Button label={LEAVE_CLASH_COPY.done} fullWidth onPress={onDone} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: minTouchTarget,
    paddingVertical: spacing.xs,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flex1: {
    flex: 1,
  },
});
