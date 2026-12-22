import { StyleSheet, View } from 'react-native';

import { StripeFeeLine } from '@/components/payments/StripeFeeLine';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import {
  canCarryOnWithStripe,
  CARRY_ON_WITH_STRIPE_LABEL,
  CONNECT_STRIPE_INTRO,
  PAYOUTS_HELD_BODY,
  PAYOUTS_HELD_TITLE,
  type StripeCardStatus,
  stripeStateCopy,
} from '@/lib/payments/stripe-connect-copy';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

type StripeConnectCardProps = {
  isAdmin: boolean;
  /** Where Stripe is up to; null when the business has not connected an account. */
  status: StripeCardStatus | null;
  connecting: boolean;
  /** Inline failure message from the connect-link mutation (no Alert on web). */
  errorText?: string | null;
  onConnect: () => void;
  /** Opens the Stripe Express dashboard; offered to admins once payments are active, or stopped. */
  onOpenDashboard?: () => void;
  openingDashboard?: boolean;
  dashboardErrorText?: string | null;
  /** The connected account id, shown once Stripe has one (web: "Account: acct_..."). */
  accountId?: string | null;
  /** True while the account's status is being read; nothing is guessed meanwhile. */
  loading?: boolean;
  /** The status read failed (web: the message and a Retry button). */
  statusError?: string | null;
  onRetry?: () => void;
  /**
   * For an admin without "Billing, payouts and admins" (web roles plan §5.3), who sees the card read
   * only (`isAdmin` false): said in place of "Ask the owner..." when there is a step to finish.
   */
  restrictedNote?: string | null;
};

/**
 * Where the business's Stripe account is up to, and the one thing to do about it: the web's Stripe
 * payments card (StripeConnectSection), in the same words. Stripe needs something, Stripe is
 * checking (nothing to do), or ready; with a warning while money is held (UX audit MO-7).
 */
export function StripeConnectCard({
  isAdmin,
  status,
  connecting,
  errorText,
  onConnect,
  onOpenDashboard,
  openingDashboard = false,
  dashboardErrorText = null,
  accountId = null,
  loading = false,
  statusError = null,
  onRetry,
  restrictedNote = null,
}: StripeConnectCardProps) {
  const { colors } = useTheme();

  if (loading || statusError) {
    return (
      <Card>
        <View style={styles.cardHeader}>
          <Text variant="label">Stripe payments</Text>
        </View>
        {statusError ? (
          <>
            <Text variant="bodySmall" tone="danger" style={styles.help}>
              {statusError}
            </Text>
            {onRetry ? <Button label="Retry" variant="secondary" fullWidth onPress={onRetry} /> : null}
          </>
        ) : (
          <Text variant="bodySmall" tone="muted" style={styles.help}>
            Checking your Stripe status…
          </Text>
        )}
      </Card>
    );
  }

  const copy = status
    ? stripeStateCopy(status)
    : { badge: 'Not connected', tone: 'warning' as const, title: null, body: CONNECT_STRIPE_INTRO };
  const button = !status ? 'Connect Stripe' : canCarryOnWithStripe(status) ? CARRY_ON_WITH_STRIPE_LABEL : null;
  const staffLine = !status
    ? 'Ask the owner to connect Stripe.'
    : status.state === 'needs_details' && !status.stopped
      ? 'Ask the owner to carry on with Stripe.'
      : null;
  const canOpenDashboard = Boolean(status?.detailsSubmitted && (status.state === 'ready' || status.stopped));

  return (
    <Card>
      <View style={styles.cardHeader}>
        <Text variant="label">Stripe payments</Text>
        <Badge label={copy.badge} tone={copy.tone} />
      </View>

      <View style={styles.help}>
        {copy.title ? <Text variant="bodyMedium">{copy.title}</Text> : null}
        <Text variant="bodySmall" tone="secondary">
          {copy.body}
        </Text>
      </View>

      {status?.state === 'ready' && status.payoutsEnabled === false ? (
        <View
          testID="stripe-payouts-held"
          style={[styles.held, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
          <Text variant="bodyMedium">{PAYOUTS_HELD_TITLE}</Text>
          <Text variant="bodySmall">{PAYOUTS_HELD_BODY}</Text>
        </View>
      ) : null}

      {isAdmin && button ? (
        <Button
          label={connecting ? 'Opening Stripe…' : button}
          // Only a look, while Stripe is probably checking (an older server does not say).
          variant={status?.state === 'unsure' ? 'secondary' : 'primary'}
          fullWidth
          loading={connecting}
          onPress={onConnect}
        />
      ) : null}

      {errorText ? (
        <Text variant="caption" tone="danger" style={styles.errorText}>
          {errorText}
        </Text>
      ) : null}

      {isAdmin && canOpenDashboard && onOpenDashboard ? (
        <View style={styles.dashboard}>
          <Button
            label={openingDashboard ? 'Opening Stripe…' : 'Open Stripe dashboard'}
            variant="secondary"
            fullWidth
            loading={openingDashboard}
            onPress={onOpenDashboard}
          />
          <Text variant="caption" tone="muted" style={styles.dashboardHelp}>
            View payouts, balance and transactions in your Stripe dashboard.
          </Text>
          {dashboardErrorText ? (
            <Text variant="caption" tone="danger" style={styles.errorText}>
              {dashboardErrorText}
            </Text>
          ) : null}
        </View>
      ) : null}

      {!isAdmin && staffLine ? (
        <Text variant="caption" tone="muted">
          {restrictedNote ?? staffLine}
        </Text>
      ) : null}

      <View style={styles.fee}>
        <StripeFeeLine />
      </View>

      {status && accountId ? (
        <Text variant="caption" tone="muted" style={styles.account} selectable>
          {`Account: ${accountId}`}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  help: {
    marginVertical: spacing.sm,
    gap: spacing.xs,
  },
  held: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  errorText: {
    marginTop: spacing.sm,
  },
  fee: {
    marginTop: spacing.sm,
  },
  account: {
    marginTop: spacing.sm,
  },
  dashboard: {
    marginTop: spacing.md,
  },
  dashboardHelp: {
    marginTop: spacing.xs,
  },
});
