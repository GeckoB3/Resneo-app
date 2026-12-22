import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { hapticError } from '@/lib/haptics';
import { openStripeOnboarding, STRIPE_ONBOARDING_COPY } from '@/lib/payments/stripe-onboarding';
import { stripeCardStatus } from '@/lib/payments/stripe-connect-copy';
import { useStripeConnect, useStripeConnectLink, useStripeDashboardLink } from '@/lib/queries/useBillingStatus';
import { ROLES_COPY, venueBillingPayoutsAdmins } from '@/lib/roles/roles';
import { useVenueContext } from '@/providers/VenueProvider';

/**
 * Everything the Stripe payments card needs, for the two screens that show it: Getting paid by
 * clients, and Plan & payments. Any team member may read the status; connecting and the Stripe
 * dashboard need the owner, or an admin with "Billing, payouts and admins" (web roles plan §5.3).
 */
export function useStripePayments(openExternal: (url: string) => void) {
  const { venue, refetch: refetchVenue } = useVenueContext();
  const accountId = venue?.stripe_connected_account_id ?? null;
  const hasAccount = Boolean(accountId);
  const isAdmin = venue?.current_user_role === 'admin';
  const canManage = isAdmin && venueBillingPayoutsAdmins(venue);

  const query = useStripeConnect(hasAccount);
  const link = useStripeConnectLink();
  const dashboard = useStripeDashboardLink();
  const [connectError, setConnectError] = useState<string | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const refetch = query.refetch;

  // Read again when the app comes back to the front, which is how an owner returns from Stripe.
  const appState = useRef<AppStateStatus>(AppState.currentState);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (appState.current.match(/inactive|background/) && next === 'active') void refetch();
      appState.current = next;
    });
    return () => sub.remove();
  }, [refetch]);

  // Stripe's pages close themselves when Stripe hands back (`/stripe-return`), and on iOS that
  // never sends the app to the background, so the status is read again here too.
  const connect = useCallback(() => {
    setConnectError(null);
    link.mutate(undefined, {
      onSuccess: ({ url }) => {
        void openStripeOnboarding(url).then((outcome) => {
          if (outcome === 'expired') setConnectError(STRIPE_ONBOARDING_COPY.expired);
          if (outcome === 'failed') setConnectError(STRIPE_ONBOARDING_COPY.failed);
          void refetch();
          void refetchVenue();
        });
      },
      onError: (err: Error) => {
        hapticError();
        setConnectError(err.message);
      },
    });
  }, [link, refetch, refetchVenue]);

  const openDashboard = useCallback(() => {
    setDashboardError(null);
    dashboard.mutate(undefined, {
      onSuccess: ({ url }) => openExternal(url),
      onError: (err: Error) => {
        hapticError();
        setDashboardError(err.message || 'Could not open the Stripe dashboard.');
      },
    });
  }, [dashboard, openExternal]);

  return {
    refetch,
    card: {
      isAdmin: canManage,
      restrictedNote: isAdmin && !canManage ? ROLES_COPY['billing.only'] : null,
      // An account id with no status read yet is "loading" or an error, never "not connected".
      status: query.data ? stripeCardStatus(query.data) : null,
      connecting: link.isPending,
      errorText: connectError,
      onConnect: connect,
      onOpenDashboard: openDashboard,
      openingDashboard: dashboard.isPending,
      dashboardErrorText: dashboardError,
      accountId,
      loading: hasAccount && query.isLoading,
      statusError: !hasAccount || query.data !== undefined
        ? null
        : query.error
          ? query.error.message || 'Failed to check Stripe status'
          : // With no connection the read waits: a connected business is not "Not connected".
            query.isPaused
            ? 'You seem to be offline, so we could not check your Stripe status.'
            : null,
      onRetry: () => void refetch(),
    },
  };
}
