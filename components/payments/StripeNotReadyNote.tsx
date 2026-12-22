import { useRouter, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { FINISH_STRIPE_LABEL, STRIPE_CARDS_NOT_READY, stripeCardStatus, stripeStateCopy } from '@/lib/payments/stripe-connect-copy';
import { useStripeConnect } from '@/lib/queries/useBillingStatus';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Beside the card payments switch while Stripe cannot take cards for the business (UX audit MO-6;
 * the web's `StripeNotReadyNote`, in its words). The business's own answer can be a little old, so
 * Stripe is asked again here: the note goes away when cards work, says so when Stripe is only
 * checking, and otherwise leads to Getting paid by clients, where set-up is finished.
 */
export function StripeNotReadyNote({ children }: { children?: string | null }) {
  const router = useRouter();
  const { colors } = useTheme();
  const query = useStripeConnect();
  // A failed or waiting read leaves the plain note: the screen it opens says more, and can try again.
  const status = query.data ? stripeCardStatus(query.data) : null;
  if (status?.chargesEnabled) return null;

  const says = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' ');
  if (status?.state === 'checking' && !status.stopped) {
    const copy = stripeStateCopy(status);
    return (
      <View style={[styles.box, { backgroundColor: colors.infoSurface, borderColor: colors.border }]}>
        <Text variant="label">{copy.title}</Text>
        <Text variant="bodySmall">{says("You can't take cards until it has finished.", copy.body, children)}</Text>
      </View>
    );
  }
  const stopped = status?.stopped === true;
  return (
    <View style={[styles.box, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      <Text variant="bodySmall">{says(stopped ? `${stripeStateCopy(status).title}.` : STRIPE_CARDS_NOT_READY, children)}</Text>
      <Button
        label={stopped ? 'Open Payments' : FINISH_STRIPE_LABEL}
        variant="secondary"
        accessibilityHint="Opens Getting paid by clients"
        onPress={() => router.push('/manage/payments' as Href)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
});
