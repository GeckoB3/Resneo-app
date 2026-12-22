import { Stack, useRouter } from 'expo-router';

import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { useAppMode } from '@/lib/mode/useAppMode';

/**
 * A link to a screen the app does not have. It says what may have happened and names the way back by
 * the side the person is on (UX audit AS-14): "Go to Today" meant nothing to a client. `/` opens
 * whichever side the root layout has mounted; signed out, that is the sign-in screen.
 */
export default function NotFoundScreen() {
  const router = useRouter();
  const { mode } = useAppMode();
  const label =
    mode === 'customer' ? 'Go to my bookings' : mode === 'staff' ? 'Go to my diary' : 'Go to the start';

  return (
    <>
      <Stack.Screen options={{ title: 'Page not found' }} />
      <Screen>
        <EmptyState
          title="We could not find that page"
          message="The link may be old, or the page may have moved."
          actionLabel={label}
          onAction={() => router.replace('/')}
        />
      </Screen>
    </>
  );
}
