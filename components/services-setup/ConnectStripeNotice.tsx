import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { openStripeOnboarding, STRIPE_ONBOARDING_COPY } from '@/lib/payments/stripe-onboarding';
import { queryKeys } from '@/lib/queries/keys';
import { useStripeConnectLink } from '@/lib/queries/useBillingStatus';
import { venueBillingPayoutsAdmins } from '@/lib/roles/roles';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';

export const CONNECT_STRIPE_COPY = {
  canConnect: 'To take deposits online, connect Stripe. You can add deposits to any service afterwards.',
  askOwner:
    'To take deposits online, the business owner needs to connect Stripe in Plan & payments. You can add deposits to any service afterwards.',
  button: 'Connect Stripe',
} as const;

/**
 * In the services set-up, where it said to "finish connecting Stripe on the web dashboard" (AP-2,
 * review 2 Dec 2026). The app connects Stripe itself, in the same auth session Plan & payments uses
 * (`openStripeOnboarding`), so the button opens Stripe's pages right here and the set-up stays
 * open behind them. Connecting needs the "Billing, payouts and admins" switch (roles plan §5.3);
 * anyone without it is told who can.
 */
export function ConnectStripeNotice() {
  const { venue, refetch: refetchVenue } = useVenueContext();
  const queryClient = useQueryClient();
  const stripeLink = useStripeConnectLink();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canConnect = venue?.current_user_role === 'admin' && venueBillingPayoutsAdmins(venue);

  if (!canConnect) {
    return (
      <Text variant="bodySmall" tone="secondary">
        {CONNECT_STRIPE_COPY.askOwner}
      </Text>
    );
  }

  const connect = () => {
    setError(null);
    stripeLink.mutate(undefined, {
      onSuccess: ({ url }) => {
        setOpening(true);
        void openStripeOnboarding(url).then((outcome) => {
          setOpening(false);
          if (outcome === 'expired') setError(STRIPE_ONBOARDING_COPY.expired);
          if (outcome === 'failed') setError(STRIPE_ONBOARDING_COPY.failed);
          // `stripeConnected` comes from the setup status; read it and the venue again.
          void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
          refetchVenue();
        });
      },
      onError: (e) => setError(e instanceof ApiError ? e.message : STRIPE_ONBOARDING_COPY.failed),
    });
  };

  return (
    <View style={styles.wrap}>
      <Text variant="bodySmall" tone="secondary">
        {CONNECT_STRIPE_COPY.canConnect}
      </Text>
      {error ? (
        <Text variant="caption" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button
        label={CONNECT_STRIPE_COPY.button}
        variant="secondary"
        size="sm"
        style={styles.button}
        loading={stripeLink.isPending || opening}
        disabled={stripeLink.isPending || opening}
        onPress={connect}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.sm,
  },
  button: {
    alignSelf: 'flex-start',
  },
});
