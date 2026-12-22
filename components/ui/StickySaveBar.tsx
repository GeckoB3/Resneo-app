import { useEffect, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

type StickySaveBarProps = {
  /** The bar slides up while there is something to save, and away once it is saved. */
  hasChanges: boolean;
  isSaving: boolean;
  onSave: () => void;
  label?: string;
  /** Keeps the bar visible but blocks Save, e.g. a field elsewhere on the screen is wrong. */
  saveDisabled?: boolean;
  /** Why the last save did not go through, said beside the button that was pressed. */
  error?: string | null;
  /** Reports the measured height, so the screen can keep its last row clear of the bar. */
  onHeight?: (height: number) => void;
};

/**
 * The Save bar of a settings screen with a Save button (UX audit AS-2): the same place and the same
 * behaviour on each, so an owner who has just used a screen that saves as she goes can see that
 * this one does not. The screen's `footer`, drawn over the bottom; give the screen
 * `bottomInset={false}` and `contentBottomPadding` of the bar's height while it shows, or the
 * bottom inset while it does not.
 */
export function StickySaveBar({
  hasChanges,
  isSaving,
  onSave,
  label = 'Save changes',
  saveDisabled = false,
  error = null,
  onHeight,
}: StickySaveBarProps) {
  const { colors } = useTheme();
  // Pad the bar past the bottom safe-area inset (home indicator / gesture nav), otherwise the
  // system covers the Save button.
  const insets = useSafeAreaInsets();
  // State rather than a ref, so the Animated.Value is stable without a ref read during render.
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(anim, {
      toValue: hasChanges ? 1 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [hasChanges, anim]);

  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [80, 0] });

  return (
    <Animated.View
      onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)}
      // Slid away, it is not there for a screen reader either.
      accessibilityElementsHidden={!hasChanges}
      importantForAccessibility={hasChanges ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.bar,
        {
          backgroundColor: colors.surfaceRaised,
          borderTopColor: colors.border,
          paddingBottom: spacing.md + insets.bottom,
          transform: [{ translateY }],
          opacity: anim,
        },
      ]}
      pointerEvents={hasChanges ? 'auto' : 'none'}>
      {error && hasChanges ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button
        label={isSaving ? 'Saving…' : label}
        fullWidth
        loading={isSaving}
        disabled={!hasChanges || isSaving || saveDisabled}
        onPress={onSave}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    gap: spacing.sm,
    // paddingBottom is applied inline (spacing.md + safe-area inset).
  },
});
