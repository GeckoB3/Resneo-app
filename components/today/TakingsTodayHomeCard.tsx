import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { TakeAmountButton } from '@/components/take-amount/TakeAmountSheet';
import { Button } from '@/components/ui/Button';
import { SectionCard } from '@/components/ui/SectionCard';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { useTakingsReport } from '@/lib/queries/usePos';
import { formatMoneyExact } from '@/lib/reports/pos-report-format';
import { minTouchTarget, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** The web's words (`TakingsTodayHomeCard`). Change both together. */
export const TAKINGS_TODAY_COPY = {
  title: 'Takings today',
  help: 'Money taken today, after refunds.',
  link: 'See takings',
  error: "We couldn't load today's takings.",
  retry: 'Try again',
} as const;

/**
 * "Takings today" on Today, with or without Checkout (UX audit MO-1; web Home). Shown only to people
 * the report answers (`show_takings_today`); a refusal from the report hides the figure. "Take an
 * amount" (MO-2) sits in it for people who may take payments.
 */
export function TakingsTodayHomeCard({ canTakeAmount }: { canTakeAmount: boolean }) {
  const router = useRouter();
  const { colors } = useTheme();
  const q = useTakingsReport('today', { reports: true });
  const { data, error } = q;

  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
    return canTakeAmount ? <TakeAmountButton /> : null;
  }

  return (
    <SectionCard elevated>
      <SectionCard.Header title={TAKINGS_TODAY_COPY.title} />
      <SectionCard.Body style={styles.body}>
        {data ? (
          <View accessible style={styles.figure}>
            <Text variant="title">{formatMoneyExact(data.totals.net_pence, data.currency)}</Text>
            <Text variant="caption" tone="muted">
              {TAKINGS_TODAY_COPY.help}
            </Text>
          </View>
        ) : q.isError || q.isPaused ? (
          <View accessibilityRole="alert" style={styles.figure}>
            <Text variant="bodySmall" tone="danger">
              {TAKINGS_TODAY_COPY.error}
            </Text>
            <Button label={TAKINGS_TODAY_COPY.retry} size="sm" variant="secondary" onPress={() => void q.refetch()} />
          </View>
        ) : (
          <Skeleton height={36} width={120} />
        )}
        {canTakeAmount ? <TakeAmountButton /> : null}
      </SectionCard.Body>
      <SectionCard.Footer style={styles.footer}>
        <Pressable
          onPress={() => router.push('/reports?tab=takings' as Href)}
          accessibilityRole="link"
          accessibilityLabel={TAKINGS_TODAY_COPY.link}
          style={styles.link}>
          <Text variant="label" color={colors.brand}>
            {`${TAKINGS_TODAY_COPY.link} →`}
          </Text>
        </Pressable>
      </SectionCard.Footer>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
  figure: { gap: spacing.xs },
  footer: { alignItems: 'flex-end' },
  link: { minHeight: minTouchTarget, justifyContent: 'center' },
});
