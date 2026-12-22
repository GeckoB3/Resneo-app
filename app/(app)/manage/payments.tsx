import { Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { StripeConnectCard } from '@/components/plan/StripeConnectCard';
import { Screen } from '@/components/ui/Screen';
import { ScreenWaiting } from '@/components/ui/ScreenWaiting';
import { Text } from '@/components/ui/Text';
import { useStripePayments } from '@/lib/payments/useStripePayments';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';

/**
 * Getting paid by clients (UX audit AS-9): connecting Stripe and where it is up to, on its own. The
 * set-up checklist and Today's warning open this. They used to open Plan & payments, where the
 * business's own ResNeo subscription comes first and Stripe is a long way down. Plan & payments
 * keeps the same card.
 */
export default function PaymentsScreen() {
  const { venue, isLoading, isError, refetch: refetchVenue } = useVenueContext();
  const [openError, setOpenError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const openExternal = useCallback((url: string) => {
    setOpenError(null);
    void WebBrowser.openBrowserAsync(url).catch(() =>
      Linking.openURL(url).catch(() => setOpenError('Could not open Stripe. Please try again.')),
    );
  }, []);
  const stripe = useStripePayments(openExternal);
  const refetchStripe = stripe.refetch;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    refetchVenue();
    await refetchStripe();
    setRefreshing(false);
  }, [refetchStripe, refetchVenue]);

  const header = <Stack.Screen options={{ headerShown: true, title: 'Getting paid by clients' }} />;
  if (isLoading || !venue) {
    return (
      <Screen padded={false}>
        {header}
        <ScreenWaiting failed={!venue && isError} onRetry={() => void refetchVenue()} />
      </Screen>
    );
  }

  return (
    <Screen scroll={false} padded={false}>
      {header}
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}>
        <Text variant="bodySmall" tone="secondary">
          Deposits and card payments from your clients go into your own Stripe account. This is separate from
          your ResNeo plan.
        </Text>
        <StripeConnectCard {...stripe.card} />
        {openError ? (
          <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
            {openError}
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.base, gap: spacing.md },
});
