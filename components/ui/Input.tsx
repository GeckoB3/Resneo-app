import { forwardRef, useCallback, useEffect, useRef, type ReactNode } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Text } from '@/components/ui/Text';
import { SELECT_TEXT_ON_FOCUS_PROP, selectAllOnFocus } from '@/components/ui/selectAllOnFocus';
import { useReduceMotion } from '@/lib/motion';
import { askRoomBelow } from '@/lib/ui/field-room';
import { DEFAULT_FONT_SCALE_MAX } from '@/lib/ui/font-scale';
import { minTouchTarget, motion, radius, spacing, typography } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

type InputProps = TextInputProps & {
  label?: string;
  error?: string;
  /** Helper text shown below when there is no error. */
  helper?: string;
  /** Marks the field as mandatory — renders a red asterisk after the label. */
  required?: boolean;
  /** Marks the field as optional — renders a muted "(optional)" after the label. */
  optional?: boolean;
  /** Optional adornment rendered inside the field, before the input. */
  leftIcon?: ReactNode;
  /** Optional control rendered inside the field, after the input (a show / hide toggle). */
  rightSlot?: ReactNode;
  /**
   * Style for the outer wrapper — use for layout (e.g. top margin/spacing).
   * The `style` prop targets the inner TextInput (text styling) only.
   */
  containerStyle?: StyleProp<ViewStyle>;
  /**
   * Room to leave between the field and the keyboard for what opens under it (search results), as
   * far as it fits. Only in a body that scrolls for the keyboard.
   */
  roomBelow?: number;
};

/**
 * Labelled text field with an animated focus ring + error state. 16px font
 * avoids the iOS zoom-on-focus that disrupts quick data entry.
 *
 * IMPORTANT: the focus ring is driven by a Reanimated shared value rather than
 * React state. Calling setState inside onFocus re-commits the view tree on the
 * new architecture (Fabric) and makes Android drop focus — the keyboard opens
 * then instantly dismisses. A shared-value update stays on the UI thread, so
 * the TextInput keeps focus.
 */
/** Number pads: their fields are pre-filled with amounts and counts more often than not. */
function isNumericKeyboard(keyboardType: TextInputProps['keyboardType'], inputMode: TextInputProps['inputMode']): boolean {
  return (
    keyboardType === 'decimal-pad' ||
    keyboardType === 'number-pad' ||
    keyboardType === 'numeric' ||
    inputMode === 'decimal' ||
    inputMode === 'numeric'
  );
}

export const Input = forwardRef<TextInput, InputProps>(function Input(
  {
    label,
    error,
    helper,
    required = false,
    optional = false,
    leftIcon,
    rightSlot,
    style,
    containerStyle,
    roomBelow,
    onFocus,
    onBlur,
    selectTextOnFocus,
    ...props
  },
  ref,
) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const focus = useSharedValue(0);
  // A number field often opens pre-filled ("35.00"); a tap selects it, so typing 5 gives 5, not
  // 35.005. A screen can still pass selectTextOnFocus={false}.
  const selectOnFocus = selectTextOnFocus ?? isNumericKeyboard(props.keyboardType, props.inputMode);
  const inputRef = useRef<TextInput | null>(null);
  const setRefs = useCallback(
    (node: TextInput | null) => {
      inputRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  useEffect(() => {
    const field = inputRef.current;
    if (field) askRoomBelow(field, roomBelow);
  }, [roomBelow]);

  const animatedBorder = useAnimatedStyle(() => ({
    borderColor: error
      ? colors.danger
      : interpolateColor(focus.get(), [0, 1], [colors.border, colors.brand]),
  }));

  const handleFocus: NonNullable<TextInputProps['onFocus']> = (e) => {
    // Reduce-motion: flip the focus ring instantly; otherwise fade it in.
    focus.set(reduceMotion ? 1 : withTiming(1, { duration: motion.fast }));
    if (selectOnFocus) selectAllOnFocus(inputRef.current, props.value ?? props.defaultValue);
    onFocus?.(e);
  };

  const handleBlur: NonNullable<TextInputProps['onBlur']> = (e) => {
    focus.set(reduceMotion ? 0 : withTiming(0, { duration: motion.fast }));
    onBlur?.(e);
  };

  return (
    <View style={[styles.wrapper, containerStyle]}>
      {label ? (
        <Text variant="label" tone="secondary">
          {label}
          {required ? (
            <Text variant="label" color={colors.danger}>
              {' *'}
            </Text>
          ) : null}
          {optional ? (
            <Text variant="label" color={colors.textMuted}>
              {' (optional)'}
            </Text>
          ) : null}
        </Text>
      ) : null}
      <Animated.View style={[styles.field, { backgroundColor: colors.surface }, animatedBorder]}>
        {leftIcon ? <View style={styles.icon}>{leftIcon}</View> : null}
        <TextInput
          ref={setRefs}
          placeholderTextColor={colors.textMuted}
          // As far as the field's other text (AX-8); the field grows by `minHeight`.
          maxFontSizeMultiplier={DEFAULT_FONT_SCALE_MAX}
          style={[styles.input, { color: colors.text }, style]}
          selectTextOnFocus={selectOnFocus && SELECT_TEXT_ON_FOCUS_PROP}
          // The visible label names the field for screen readers too; a caller can still pass its own.
          accessibilityLabel={typeof label === 'string' ? label : undefined}
          {...props}
          onFocus={handleFocus}
          onBlur={handleBlur}
        />
        {rightSlot ? <View style={styles.icon}>{rightSlot}</View> : null}
      </Animated.View>
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : helper ? (
        <Text variant="caption" tone="muted">
          {helper}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    gap: spacing.sm,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTouchTarget,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    gap: spacing.sm,
  },
  icon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    ...typography.body,
    paddingVertical: spacing.md,
    // Android: an empty line is taller than a filled one, so an empty box could "scroll" and kept a
    // drag that started on it: the page did not move.
    includeFontPadding: false,
  },
});
