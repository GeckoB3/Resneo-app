import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { spacing } from '@/theme/index';

/**
 * "Dismiss" on a Today notice (owner, 3 Dec 2026): hides the notice and takes it out of the
 * needs-attention badge. It changes nothing else; the notice comes back when something new is in it
 * (`lib/today/dismissed-notices.ts`).
 */
export function DismissNoticeButton({ onPress, what }: { onPress: () => void; what: string }) {
  return (
    <Button
      label="Dismiss"
      variant="ghost"
      size="sm"
      accessibilityLabel={`Dismiss: ${what}`}
      accessibilityHint="Hides this until something new comes in. Nothing else changes."
      onPress={onPress}
    />
  );
}

/** A card header's right-hand side holding a count badge and Dismiss side by side. */
export function NoticeHeaderRight({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
