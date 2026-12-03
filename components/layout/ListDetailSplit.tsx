import { useEffect, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, findNodeHandle, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

type Props = {
  /** Side by side (a wide tablet, `useIsSplitView`). False: the list alone, exactly as on a phone. */
  split: boolean;
  /** The list, unchanged. */
  children: ReactNode;
  /** What is chosen, or null for nothing chosen yet. */
  detail: ReactNode | null;
  /** Shown on the right while nothing is chosen. */
  emptyDetailText: string;
};

/**
 * List on the left, the chosen item on the right (AP-12, UX plan Phase 6), on a wide tablet only.
 * On a phone, or a tablet window too narrow for two panes, it renders the list and nothing else,
 * so the phone layout is the one it always was.
 *
 * The list comes first in the view tree, so VoiceOver, TalkBack and a hardware keyboard's Tab key
 * reach it before the detail, the same reading order as left to right.
 */
export function ListDetailSplit({ split, children, detail, emptyDetailText }: Props) {
  const { colors } = useTheme();
  if (!split) return <>{children}</>;
  return (
    <View style={styles.row} testID="split-view">
      <View style={[styles.list, { borderRightColor: colors.border }]} testID="split-list">
        {children}
      </View>
      <View style={[styles.detail, { backgroundColor: colors.background }]} testID="split-detail">
        {detail ?? (
          <View style={styles.empty}>
            <Text variant="bodySmall" tone="secondary" style={styles.emptyText}>
              {emptyDetailText}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * Moves VoiceOver and TalkBack to the detail when a new item is chosen, so a screen-reader user
 * hears what opened rather than staying on the row they tapped.
 */
export function FocusOnChange({ focusKey, children }: { focusKey: string; children: ReactNode }) {
  const ref = useRef<View>(null);
  useEffect(() => {
    const node = ref.current ? findNodeHandle(ref.current) : null;
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }, [focusKey]);
  return (
    <View ref={ref} style={styles.fill} accessible={false} testID="split-detail-focus">
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
  },
  list: {
    width: '40%',
    minWidth: 340,
    maxWidth: 460,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  detail: {
    flex: 1,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    textAlign: 'center',
  },
});
