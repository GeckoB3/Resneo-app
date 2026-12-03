import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { SectionCard } from '@/components/ui/SectionCard';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { hapticSuccess, hapticTap, hapticWarning } from '@/lib/haptics';
import { useSetupStatus } from '@/lib/queries/useSetupStatus';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useUpdateVenueOnboarding } from '@/lib/queries/useVenueOnboarding';
import {
  GO_LIVE_COPY,
  goLiveState,
  normaliseCurrency,
  otherCurrency,
  pricesLine,
  switchCurrencyLabel,
} from '@/lib/venue/go-live';
import { useToast } from '@/providers/ToastProvider';
import { useVenueContext } from '@/providers/VenueProvider';
import { minTouchTarget, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** The server's sentence when it refuses, or a plain retry. */
function refusal(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? error.message : fallback;
}

/**
 * "You're ready to take bookings" (AP-1, owner decision 5, review 2 Dec 2026): how a business set up
 * in the app finishes set-up. Admins only, and only until set-up is finished; it then disappears.
 *
 * Until the profile, opening hours and a calendar are done it lists what is missing, each a tap
 * from the app screen that does it. Then it shows the currency, which can still change here and is
 * fixed once the business goes live, and the Go live button (`PATCH /api/venue/onboarding`).
 */
export function GoLiveCard() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  const setupQuery = useSetupStatus(isAdmin);
  const { venue } = useVenueContext();
  const update = useUpdateVenueOnboarding();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<'currency' | 'live' | null>(null);

  const state = goLiveState(isAdmin ? setupQuery.data : undefined, venue?.opening_hours);
  if (!state.show) return null;

  const currency = normaliseCurrency(venue?.currency);

  const changeCurrency = () => {
    hapticTap();
    setError(null);
    setPending('currency');
    update.mutate(
      { currency: otherCurrency(currency) },
      {
        onError: (e) => {
          hapticWarning();
          setError(refusal(e, GO_LIVE_COPY.currencyFailed));
        },
        onSettled: () => setPending(null),
      },
    );
  };

  const goLive = () => {
    hapticTap();
    setError(null);
    setPending('live');
    update.mutate(
      { onboarding_completed: true },
      {
        onSuccess: () => {
          hapticSuccess();
          toast.success(GO_LIVE_COPY.liveToast);
          void setupQuery.refetch();
        },
        onError: (e) => {
          hapticWarning();
          setError(refusal(e, GO_LIVE_COPY.failed));
        },
        onSettled: () => setPending(null),
      },
    );
  };

  return (
    <SectionCard elevated>
      <SectionCard.Header
        title={state.ready ? GO_LIVE_COPY.readyTitle : GO_LIVE_COPY.notReadyTitle}
        description={state.ready ? GO_LIVE_COPY.readyBody : GO_LIVE_COPY.notReadyBody}
      />
      <SectionCard.Body style={styles.body}>
        {state.ready ? (
          <>
            <View style={styles.currency}>
              <Text variant="bodySmall">{pricesLine(currency)}</Text>
              <Text variant="caption" tone="muted">
                {GO_LIVE_COPY.currencyLocked}
              </Text>
              <Button
                label={switchCurrencyLabel(currency)}
                variant="ghost"
                size="sm"
                style={styles.alignStart}
                loading={pending === 'currency'}
                disabled={pending !== null}
                onPress={changeCurrency}
              />
            </View>
            {error ? (
              <Text variant="caption" tone="danger" accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            <Button
              label={GO_LIVE_COPY.goLive}
              fullWidth
              loading={pending === 'live'}
              disabled={pending !== null}
              onPress={goLive}
            />
          </>
        ) : (
          state.missing.map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={() => {
                hapticTap();
                router.push(item.route);
              }}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
              <Text variant="bodySmall" color={colors.textMuted}>
                ○
              </Text>
              <Text variant="bodySmall" style={styles.rowLabel}>
                {item.label}
              </Text>
              <SymbolView
                name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                tintColor={colors.textMuted}
                size={14}
              />
            </Pressable>
          ))
        )}
      </SectionCard.Body>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.sm,
  },
  currency: {
    gap: spacing.xs,
  },
  alignStart: {
    alignSelf: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: minTouchTarget,
  },
  rowLabel: {
    flex: 1,
    minWidth: 0,
  },
});
