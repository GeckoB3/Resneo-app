import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { OfflineDiaryView } from '@/components/calendar/offline/OfflineDiaryView';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Screen } from '@/components/ui/Screen';
import { useServerReach } from '@/lib/network/server-reach';
import { useIsOffline } from '@/lib/network/useIsOffline';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/theme/useTheme';

/** A wait this long is worth filling with the saved diary, whatever is causing it. */
const SHOW_SAVED_AFTER_MS = 6_000;

/**
 * Where a signed-in person waits while the app works out which side to show
 * them.
 *
 * **A real screen rather than an overlay, deliberately.** The root router needs
 * exactly one active destination at every moment: Expo Router falls back to
 * "the first available unprotected screen" when no guarded one is active, and
 * the first unprotected sibling is `set-password`, so without this the app
 * would flash a set-a-password form at people who already have one.
 *
 * It is also what lets the router avoid mounting a side before it knows which.
 * The alternative, mounting the staff side immediately and correcting later, is
 * a navigator unmount, and Expo Router's documented behaviour is to remove
 * every history entry for a screen whose guard turns false. That is the shape
 * of the crash loop this app suffered on 2026-08-16.
 *
 * It says nothing about staff or customers, because at this point we do not
 * know, and a wrong guess in the copy is worse than a neutral word.
 */
export default function ModeLoadingScreen() {
  const { colors } = useTheme();
  const offline = useIsOffline();
  const { waitingForConnection, retryConnection } = useAuth();
  const unreachable = useServerReach() === false;
  const [retrying, setRetrying] = useState(false);
  const [longWait, setLongWait] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLongWait(true), SHOW_SAVED_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  const waiting = (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <LoadingState message="Loading your account…" />
    </View>
  );
  /*
    Offline, the account check cannot finish (React Query holds it until the connection returns),
    so a cold start without signal waited here for good. If this phone has a saved diary for the
    person signed in, it is shown instead, read only (AP-7, UX plan Phase 6); when the connection
    comes back the check finishes and the router moves on as usual.

    `waitingForConnection` is the same thing seen from the login: it is saved here but could not be
    renewed. It also covers a phone joined to Wi-Fi that has no internet, which does not count as
    offline. No saved diary (a client, or a build that cannot keep one): say so, rather than spin.
  */
  if (offline || waitingForConnection) {
    const retry = async () => {
      setRetrying(true);
      try {
        await retryConnection();
      } finally {
        setRetrying(false);
      }
    };
    const noDiary = retrying ? (
      waiting
    ) : (
      <Screen>
        <EmptyState
          title="No connection"
          message="You're still signed in. ResNeo will open by itself when you're back online."
          actionLabel={waitingForConnection ? 'Try again' : undefined}
          onAction={waitingForConnection ? () => void retry() : undefined}
        />
      </Screen>
    );
    return <OfflineDiaryView fallback={waiting} none={noDiary} />;
  }
  /*
    Wi-Fi with no internet, or an answer that is taking its time, with a login that is still good:
    the check will settle by itself, so without a saved diary this simply goes on waiting.
  */
  if (unreachable || longWait) return <OfflineDiaryView fallback={waiting} none={waiting} />;
  return waiting;
}
