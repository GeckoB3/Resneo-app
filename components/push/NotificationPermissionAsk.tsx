import { usePathname } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { CUSTOMER_PUSH_ASK_COPY, PUSH_ASK_COPY, pushAskSnoozed, pushPermissionState, snoozePushAsk } from '@/lib/push/permission-ask';
import { registerCurrentDeviceForPush } from '@/lib/push/registerDevice';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { isSiteOfferDue, subscribeSiteOffer } from '@/lib/sites/active-site';
import { openOverlayCount } from '@/lib/ui/open-overlays';
import { useStartupPromptTurn } from '@/lib/ui/startup-prompts';
import { useAppLock } from '@/providers/AppLockProvider';
import { useAuth } from '@/providers/AuthProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** How long after the staff app opens before the sheet may appear: the first screen settles first. */
export const PUSH_ASK_DELAY_MS = 3_000;
/** How often to look again while something else (a sheet, the site picker) is in front. */
const PUSH_ASK_RETRY_MS = 4_000;

/**
 * "Get new bookings and cancellations as they happen" (web UX review AP-11): the reason, before the
 * OS asks for notification permission. Staff only (the (app) layout mounts it once the staff check
 * has passed); a customer is asked as before.
 *
 * It waits its turn: never over the Face ID lock, the Tap to Pay introduction (they take turns,
 * `useStartupPromptTurn`), the site picker after sign-in, or any sheet already open. "Turn on
 * notifications" raises the OS question and registers this phone; "Not now" is remembered for this
 * person for two weeks. Nothing shows where permission is already given or was refused for good.
 */
export function NotificationPermissionAsk({
  ready,
  audience = 'staff',
}: {
  ready: boolean;
  /** Who is being asked: the staff side (booking alerts) or a client (their own bookings). */
  audience?: 'staff' | 'customer';
}) {
  const copy = audience === 'customer' ? CUSTOMER_PUSH_ASK_COPY : PUSH_ASK_COPY;
  const { colors } = useTheme();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const accessToken = useAccessToken();
  const { isLocked } = useAppLock();
  const pathname = usePathname();
  const siteOfferDue = useSyncExternalStore(subscribeSiteOffer, isSiteOfferDue, isSiteOfferDue);
  const [due, setDue] = useState(false);
  const [busy, setBusy] = useState(false);

  // Is the question still open for this person on this phone? Looked at once the app is ready, after
  // a short pause, and again while something else is in front.
  useEffect(() => {
    if (!ready || !userId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const check = async () => {
      if (cancelled) return;
      if (openOverlayCount() > 0) {
        timer = setTimeout(() => void check(), PUSH_ASK_RETRY_MS);
        return;
      }
      const [state, snoozed] = await Promise.all([pushPermissionState(), pushAskSnoozed(userId)]);
      if (!cancelled && state === 'undetermined' && !snoozed) setDue(true);
    };
    timer = setTimeout(() => void check(), PUSH_ASK_DELAY_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [ready, userId]);

  const clear = !isLocked && !siteOfferDue && !pathname.startsWith('/sites');
  const turn = useStartupPromptTurn('push-permission-ask', due && clear);
  const visible = due && clear && turn;

  async function turnOn() {
    if (!accessToken) {
      setDue(false);
      return;
    }
    setBusy(true);
    try {
      // Raises the OS question, then registers this phone for this side's notifications.
      await registerCurrentDeviceForPush({ accessToken, audience });
    } finally {
      setBusy(false);
      setDue(false);
    }
  }

  function notNow() {
    setDue(false);
    if (userId) void snoozePushAsk(userId);
  }

  return (
    <Sheet visible={visible} onClose={notNow}>
      <View style={styles.body} testID="push-permission-ask">
        <View style={[styles.icon, { backgroundColor: colors.brandSubtle }]}>
          <SymbolView
            name={{ ios: 'bell.badge.fill', android: 'notifications_active', web: 'notifications_active' }}
            tintColor={colors.brand}
            size={28}
          />
        </View>
        <Text variant="heading" accessibilityRole="header" style={styles.center}>
          {copy.title}
        </Text>
        <Text variant="body" tone="secondary" style={styles.center}>
          {copy.body}
        </Text>
        <View style={styles.buttons}>
          <Button label={copy.turnOn} size="lg" fullWidth loading={busy} onPress={() => void turnOn()} />
          <Button label={copy.notNow} variant="ghost" fullWidth disabled={busy} onPress={notNow} />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
    alignItems: 'center',
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    textAlign: 'center',
  },
  buttons: {
    alignSelf: 'stretch',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});
