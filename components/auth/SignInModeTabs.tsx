import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FIXED_LAYOUT_FONT_SCALE } from '@/lib/ui/font-scale';
import { minTouchTarget, radius, spacing, typography } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

export type SignInMode = 'password' | 'magic';

type SignInModeTabsProps = {
  mode: SignInMode;
  onModeChange: (mode: SignInMode) => void;
};

/** The words on the second tab. */
export const EMAIL_CODE_TAB_LABEL = 'Email me a code';

/**
 * Password / email-a-code toggle, matching the segmented control on the web login page. Staff
 * login defaults to Password first (same as the web /login).
 *
 * The second tab said "Magic Link", which is jargon (HF-9, AP-5, review 2 Dec 2026). The web now
 * says "Email me a link", because on the web the email's button signs you in. Here the same email
 * is used for its code, which the app checks itself (`verifySignInCode`), so the tab promises a
 * code.
 */
export function SignInModeTabs({ mode, onModeChange }: SignInModeTabsProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.track, { backgroundColor: colors.surface }]}>
      <ModeTab
        label="Password"
        selected={mode === 'password'}
        onPress={() => {
          onModeChange('password');
        }}
      />
      <ModeTab
        label={EMAIL_CODE_TAB_LABEL}
        selected={mode === 'magic'}
        onPress={() => {
          onModeChange('magic');
        }}
      />
    </View>
  );
}

type ModeTabProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

function ModeTab({ label, selected, onPress }: ModeTabProps) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.tab,
        selected
          ? {
              backgroundColor: colors.surfaceRaised,
              boxShadow: '0 1px 4px rgba(0, 0, 0, 0.08)',
              elevation: 1,
            }
          : undefined,
      ]}>
      <Text
        // A segmented control of two equal tabs: the 130% cap stays (AX-8).
        maxFontSizeMultiplier={FIXED_LAYOUT_FONT_SCALE}
        style={[
          styles.tabLabel,
          { color: selected ? colors.text : colors.textSecondary },
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: radius.md,
    padding: spacing.xs,
    gap: spacing.xs,
    marginBottom: spacing.xl,
  },
  tab: {
    flex: 1,
    minHeight: minTouchTarget - 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
  },
  tabLabel: {
    ...typography.label,
  },
});
