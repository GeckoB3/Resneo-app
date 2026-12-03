import { createContext, useContext, type ReactNode } from 'react';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { DEFAULT_FONT_SCALE_MAX, FIXED_LAYOUT_FONT_SCALE } from '@/lib/ui/font-scale';
import { typography, type TypographyVariant } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** Named text tones map to theme colours; or pass any colour string to `color`. */
type TextTone = 'default' | 'secondary' | 'muted' | 'brand' | 'accent' | 'danger' | 'success' | 'onColor';

type TextProps = RNTextProps & {
  /** Typography variant from the theme (default: `body`). */
  variant?: TypographyVariant;
  /** Semantic tone, resolved from the active theme. */
  tone?: TextTone;
  /** Explicit colour override — wins over `tone`. */
  color?: string;
  /**
   * Text inside a layout whose size is fixed (a time gutter, a segmented control, an avatar): it
   * grows with the phone's text size only to 130% (`FIXED_LAYOUT_FONT_SCALE`), so it cannot clip
   * or spill out. Everything else grows to twice its size (AX-8).
   */
  fixedLayout?: boolean;
};

/** The cap every `Text` below a `FixedTextScale` takes by default; null outside one. */
const FixedTextScaleContext = createContext<number | null>(null);

/**
 * A region of fixed-size layout (the diary grids and their appointment bars): every `Text` inside
 * grows only to 130% with the phone's text size, as if each had `fixedLayout`. A `Text` can still
 * pass its own `maxFontSizeMultiplier`.
 */
export function FixedTextScale({ children }: { children: ReactNode }) {
  return <FixedTextScaleContext.Provider value={FIXED_LAYOUT_FONT_SCALE}>{children}</FixedTextScaleContext.Provider>;
}

/**
 * Themed text primitive. Applies the Inter-based typography token + a colour.
 * Prefer this over raw <Text> so type + colour stay consistent app-wide.
 */
export function Text({ variant = 'body', tone = 'default', color, fixedLayout = false, style, ...props }: TextProps) {
  const { colors } = useTheme();
  const regionCap = useContext(FixedTextScaleContext);

  const toneColor: Record<TextTone, string> = {
    default: colors.text,
    secondary: colors.textSecondary,
    muted: colors.textMuted,
    brand: colors.brand,
    accent: colors.accent,
    danger: colors.danger,
    success: colors.success,
    onColor: colors.onColor,
  };

  return (
    <RNText
      // Honour Dynamic Type: up to twice the size in lists, forms and sheets, which grow with it
      // (AX-8). Fixed-size layouts keep a lower cap (`fixedLayout`, `FixedTextScale`) so tight
      // line-heights and fixed-width columns don't clip. Callers can still override per instance.
      maxFontSizeMultiplier={fixedLayout ? FIXED_LAYOUT_FONT_SCALE : (regionCap ?? DEFAULT_FONT_SCALE_MAX)}
      style={[typography[variant], { color: color ?? toneColor[tone] }, style]}
      {...props}
    />
  );
}
