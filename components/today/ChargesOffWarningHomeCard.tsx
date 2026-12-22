import { useRouter, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { SectionCard } from '@/components/ui/SectionCard';
import { DismissNoticeButton } from '@/components/today/DismissNoticeButton';
import { Text } from '@/components/ui/Text';
import { useChargesOffWarning } from '@/lib/queries/useChargesOffWarning';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { chargesOffNotice, useNotice } from '@/lib/today/dismissed-notices';
import { spacing } from '@/theme/index';

/** Where "Go to Payments" goes: the screen that is only about Stripe (UX audit AS-9). */
export const CHARGES_OFF_PAYMENTS_HREF = '/manage/payments';

/**
 * The Today screen's warning when the business's Stripe account cannot take charges yet (web
 * R1122-CS1): which paid services, classes and events clients cannot book online, and what to
 * do, in the web dashboard's words. Admins only, as only they can finish Stripe set-up. Hidden
 * when nothing is affected or the warning cannot be read.
 */
export function ChargesOffWarningHomeCard() {
  const router = useRouter();
  const isAdmin = useStaffMe().data?.staff?.role === 'admin';
  const query = useChargesOffWarning(isAdmin);
  const shown = isAdmin ? query.data : null;
  const notice = useNotice('chargesOff', chargesOffNotice(shown));
  if (!shown || notice.hidden) return null;

  return (
    <SectionCard elevated>
      <SectionCard.Header
        title={shown.title}
        right={<DismissNoticeButton onPress={notice.dismiss} what="the payments warning" />}
      />
      <View style={styles.body}>
        <Text variant="bodySmall" tone="secondary">
          {shown.message}
        </Text>
      </View>
      <SectionCard.Footer style={styles.footer}>
        <Button
          label="Go to Payments"
          variant="secondary"
          size="sm"
          accessibilityHint="Opens Getting paid by clients, where you finish setting up Stripe"
          onPress={() => router.push(CHARGES_OFF_PAYMENTS_HREF as Href)}
        />
      </SectionCard.Footer>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.base, paddingBottom: spacing.sm },
  footer: { alignItems: 'flex-end', paddingTop: spacing.xs },
});
