import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { StatusLine } from '@/components/pos/setup/parts';
import { StripeFeeLine } from '@/components/payments/StripeFeeLine';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { openStripeOnboarding, STRIPE_ONBOARDING_COPY } from '@/lib/payments/stripe-onboarding';
import { canCarryOnWithStripe, CARRY_ON_WITH_STRIPE_LABEL, stripeCardStatus, stripeStateCopy } from '@/lib/payments/stripe-connect-copy';
import { setupT } from '@/lib/pos/setup/copy';
import { useStripeConnect, useStripeConnectLink } from '@/lib/queries/useBillingStatus';
import { ROLES_COPY } from '@/lib/roles/roles';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';

export type StripeState = 'none' | 'pending' | 'done';

/**
 * Stripe's state for taking cards (design 6.3 W3): not connected (no account, or its details not
 * sent yet), checking (details sent, charges not on yet), or connected. Read again whenever the app
 * comes back to the front, which is how the owner comes back from Stripe's own pages.
 */
export function useStripeState(): {
  state: StripeState;
  status: ReturnType<typeof stripeCardStatus> | null;
  loading: boolean;
  refetch: () => void;
} {
  const query = useStripeConnect(true);
  const { refetch: refetchVenue } = useVenueContext();
  const refetchStripe = query.refetch;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void refetchStripe();
      refetchVenue();
    });
    return () => sub.remove();
  }, [refetchStripe, refetchVenue]);
  const status = query.data ?? null;
  const state: StripeState = !status ? 'none' : status.charges_enabled ? 'done' : status.details_submitted ? 'pending' : 'none';
  return { state, status: status ? stripeCardStatus(status) : null, loading: query.isLoading || (query.isPaused && query.data === undefined), refetch: () => void refetchStripe() };
}

/**
 * The Stripe part of W3 and of "Get this phone ready": "First, connect Stripe" with the button
 * (Stripe's own pages open in an auth session that closes when Stripe hands back, as Plan &
 * payments does: `openStripeOnboarding`), "Stripe is checking your
 * details", or "Stripe is connected". Only an admin can connect, and only the owner or an admin
 * with "Billing, payouts and admins" (web roles plan §5.3): connecting sets up payouts, which
 * `POST /api/venue/stripe-connect` refuses anyone else. A server before roles says nothing, so
 * every admin can.
 */
export function StripeBlock({ isAdmin, title = true }: { isAdmin: boolean; title?: boolean }) {
  const { state, status, loading, refetch } = useStripeState();
  const link = useStripeConnectLink();
  const { venue, refetch: refetchVenue } = useVenueContext();
  const canConnect = isAdmin && venue?.current_user_billing_payouts_admins !== false;
  const [error, setError] = useState<string | null>(null);

  if (loading) return null;
  if (state === 'done') return <StatusLine tone="done">{setupT('setup.cards.stripe.done')}</StatusLine>;

  const connect = () => {
    setError(null);
    link.mutate(undefined, {
      onSuccess: ({ url }) => {
        void openStripeOnboarding(url).then((outcome) => {
          if (outcome === 'expired') setError(STRIPE_ONBOARDING_COPY.expired);
          if (outcome === 'failed') setError(setupT('app.setup.cards.stripe.failed'));
          refetch();
          refetchVenue();
        });
      },
      onError: () => setError(setupT('app.setup.cards.stripe.failed')),
    });
  };

  const errorLine = error ? (
    <Text variant="caption" tone="danger" accessibilityRole="alert">
      {error}
    </Text>
  ) : null;

  // Details sent, cards not on yet: Stripe is checking them, or wants something more. It used to say
  // "checking" either way (UX audit MO-7).
  if (state === 'pending' && status) {
    const copy = stripeStateCopy(status);
    return (
      <View style={styles.stack}>
        <StatusLine tone="info">{`${copy.title}. ${copy.body}`}</StatusLine>
        {canConnect && canCarryOnWithStripe(status) ? (
          <Button
            label={CARRY_ON_WITH_STRIPE_LABEL}
            variant="secondary"
            onPress={connect}
            loading={link.isPending}
            fullWidth
          />
        ) : null}
        {errorLine}
        <Text variant="bodySmall" tone="secondary">
          {setupT('setup.cards.stripe.carryOn')}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      {title ? (
        <Text variant="subheading" accessibilityRole="header">
          {setupT('setup.cards.stripe.none.title')}
        </Text>
      ) : null}
      <Text variant="bodySmall" tone="secondary">
        {setupT('setup.cards.stripe.none.body')}
      </Text>
      {canConnect ? (
        <Button label={setupT('setup.cards.stripe.none.button')} onPress={connect} loading={link.isPending} fullWidth />
      ) : (
        <Text variant="caption" tone="muted">
          {isAdmin ? ROLES_COPY['billing.only'] : setupT('app.setup.cards.stripe.adminOnly')}
        </Text>
      )}
      <StripeFeeLine />
      {errorLine}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.sm },
});
