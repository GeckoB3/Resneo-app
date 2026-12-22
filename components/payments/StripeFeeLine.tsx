import { Linking } from 'react-native';

import { Text } from '@/components/ui/Text';
import { STRIPE_FEE_LINE, STRIPE_PRICES_LINK_LABEL, STRIPE_PRICES_URL } from '@/lib/payments/stripe-connect-copy';
import { useTheme } from '@/theme/useTheme';

/** Stripe's own fee, with its prices a tap away: where Stripe is connected and where cards are switched on (MO-9). */
export function StripeFeeLine() {
  const { colors } = useTheme();
  return (
    <Text variant="caption" tone="muted">
      {`${STRIPE_FEE_LINE} `}
      <Text
        variant="caption"
        color={colors.brand}
        accessibilityRole="link"
        style={{ textDecorationLine: 'underline' }}
        onPress={() => void Linking.openURL(STRIPE_PRICES_URL)}>
        {STRIPE_PRICES_LINK_LABEL}
      </Text>
    </Text>
  );
}
