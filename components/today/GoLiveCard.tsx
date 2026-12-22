import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { readVenueSlug } from '@/components/today/setup-checklist-steps';
import { Button } from '@/components/ui/Button';
import { SectionCard } from '@/components/ui/SectionCard';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { hapticSuccess, hapticTap, hapticWarning } from '@/lib/haptics';
import { reportActivationEvent } from '@/lib/metrics/reportActivationEvent';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { useSetupStatus } from '@/lib/queries/useSetupStatus';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useUpdateVenueOnboarding } from '@/lib/queries/useVenueOnboarding';
import { publicBookingUrl } from '@/lib/share/share-booking-link';
import {
  GO_LIVE_COPY,
  type GoLiveItem,
  goLiveState,
  liveButEmptyBody,
  nearlyReadyBody,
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
 *
 * With nothing to book yet it says so, before and after going live, and keeps the button (UX audit
 * AS-1). Once live it stays for this visit with the link to copy and the page to open. It is the
 * one set-up card until then: the checklist takes over afterwards (`SetupCards`).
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
  const [justLive, setJustLive] = useState(false);
  const accessToken = useAccessToken();

  const status = isAdmin ? setupQuery.data : undefined;
  const state = goLiveState(status, venue?.opening_hours);
  const missingBookable = !state.bookable;

  if (justLive && status) {
    const slug = readVenueSlug(status);
    return (
      <SectionCard elevated>
        <SectionCard.Header
          title={GO_LIVE_COPY.liveTitle}
          description={missingBookable ? liveButEmptyBody(status.booking_model) : GO_LIVE_COPY.liveBody}
        />
        <SectionCard.Body style={styles.body}>
          {slug ? (
            <View style={styles.actions}>
              <Button
                label={GO_LIVE_COPY.copyLink}
                variant={missingBookable ? 'secondary' : 'primary'}
                onPress={() => {
                  void Clipboard.setStringAsync(publicBookingUrl(slug)).then(() => {
                    hapticSuccess();
                    toast.success(GO_LIVE_COPY.linkCopied);
                    reportActivationEvent(accessToken, 'booking_link_copied');
                  });
                }}
              />
              <Button
                label={GO_LIVE_COPY.openPage}
                variant="secondary"
                onPress={() => {
                  hapticTap();
                  void Linking.openURL(publicBookingUrl(slug));
                }}
              />
            </View>
          ) : null}
          <Button label={GO_LIVE_COPY.done} variant="ghost" onPress={() => setJustLive(false)} />
        </SectionCard.Body>
      </SectionCard>
    );
  }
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
          setJustLive(true);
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

  const itemRow = (item: GoLiveItem) => (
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
  );

  const title = !state.ready
    ? GO_LIVE_COPY.notReadyTitle
    : missingBookable
      ? GO_LIVE_COPY.nearlyTitle
      : GO_LIVE_COPY.readyTitle;
  const description = !state.ready
    ? GO_LIVE_COPY.notReadyBody
    : missingBookable
      ? nearlyReadyBody(status?.booking_model)
      : GO_LIVE_COPY.readyBody;

  return (
    <SectionCard elevated>
      <SectionCard.Header title={title} description={description} />
      <SectionCard.Body style={styles.body}>
        {state.missing.map(itemRow)}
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
              variant={missingBookable ? 'secondary' : 'primary'}
              fullWidth
              loading={pending === 'live'}
              disabled={pending !== null}
              onPress={goLive}
            />
          </>
        ) : null}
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
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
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
