import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { UNDO_COPY, undoHeadline, type PendingUndo } from '@/lib/booking/status-undo';
import { minTouchTarget, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** Whole seconds left on the offer, never below zero. */
export function secondsLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / 1000));
}

/** "We'll message the client in 42 seconds.", on a one-second clock that runs only while shown. */
function HeldCountdown({ expiresAt, color }: { expiresAt: number; color: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <Text variant="caption" color={color}>
      {UNDO_COPY.heldNote(secondsLeft(expiresAt, now))}
    </Text>
  );
}

/**
 * The bar the booking sheet shows after Cancel, No-show, Complete (DD-3) or Arrived (AD-9): what happened, Undo,
 * and for a cancel whose message the server is holding, "Send now" and when the client will be
 * told. Announced to screen readers as it appears.
 */
export function UndoBar({
  pending,
  onUndo,
  onSendNow,
}: {
  pending: PendingUndo | null;
  onUndo: () => void;
  onSendNow: () => void;
}) {
  const { colors } = useTheme();
  if (!pending) return null;
  const held = pending.notifyDeferred;
  const headline = undoHeadline(pending.kind);

  return (
    <View
      testID="booking-undo-bar"
      accessibilityLiveRegion="polite"
      style={[styles.bar, { backgroundColor: colors.inverseSurface }]}>
      <View style={styles.text}>
        <Text variant="bodyMedium" color={colors.onInverse} accessibilityRole="alert">
          {headline}
        </Text>
        {held ? <HeldCountdown key={pending.expiresAt} expiresAt={pending.expiresAt} color={colors.onInverse} /> : null}
      </View>
      {held ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${UNDO_COPY.sendNow}: message the client now`}
          onPress={onSendNow}
          style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}>
          <Text variant="label" color={colors.onInverse}>
            {UNDO_COPY.sendNow}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${UNDO_COPY.undo}: ${headline}`}
        onPress={onUndo}
        style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}>
        <Text variant="label" color={colors.accent}>
          {UNDO_COPY.undo}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingLeft: spacing.base,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
  },
  text: {
    flex: 1,
    minWidth: 140,
    paddingVertical: spacing.xs,
  },
  action: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
