/**
 * The top of the Services list: the billing lock notice (SVC-F1), then New service and, where
 * offered, Set up with AI. While the bill has paused changes both buttons are off, as on the web's
 * Services page; the server refuses the save either way.
 */
import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { BillingLockNotice, useVenueBillingLock } from '@/components/billing/BillingLockNotice';
import { Button } from '@/components/ui/Button';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

export function ServicesCreateActions({
  canCreate,
  canUseAiSetup,
  onCreate,
  onAiSetup,
}: {
  canCreate: boolean;
  canUseAiSetup: boolean;
  onCreate: () => void;
  onAiSetup: () => void;
}) {
  const { colors } = useTheme();
  const locked = useVenueBillingLock().lock !== null;
  return (
    <>
      <BillingLockNotice />
      {canCreate ? (
        canUseAiSetup ? (
          <View style={styles.headerActions}>
            <Button label="New service" onPress={onCreate} disabled={locked} style={styles.headerAction} />
            <Button
              label="Set up with AI"
              variant="secondary"
              onPress={onAiSetup}
              disabled={locked}
              style={styles.headerAction}
              leftIcon={
                <SymbolView
                  name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
                  tintColor={colors.brand}
                  size={18}
                />
              }
            />
          </View>
        ) : (
          <Button label="New service" onPress={onCreate} disabled={locked} fullWidth />
        )
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', gap: spacing.sm },
  headerAction: { flex: 1 },
});
