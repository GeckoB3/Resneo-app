import { useRouter, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SectionCard } from '@/components/ui/SectionCard';
import { DismissNoticeButton, NoticeHeaderRight } from '@/components/today/DismissNoticeButton';
import { ERASURE_COPY, erasureRequestsHeadline } from '@/lib/guests/erasure-request-copy';
import { useClientErasureRequests } from '@/lib/queries/useClientErasureRequests';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { erasureNotice, useNotice } from '@/lib/today/dismissed-notices';
import { spacing } from '@/theme/index';

/** Where Review goes: the Clients list, whose box at the top answers each request. */
export const ERASURE_REQUESTS_HREF = '/clients';

/**
 * The Today screen's count of clients who deleted their ResNeo account and asked to be deleted
 * (web PLAT-30 `ClientErasureRequestsHomeCard`): admins only, as they answer them. Review opens the
 * Clients list. Hidden when none wait or the requests cannot be read.
 */
export function ClientErasureRequestsHomeCard() {
  const router = useRouter();
  const isAdmin = useStaffMe().data?.staff?.role === 'admin';
  const query = useClientErasureRequests(null, { enabled: isAdmin });
  const n = query.data?.requests.length ?? 0;
  const notice = useNotice('erasure', erasureNotice(query.data?.requests));
  if (!isAdmin || n === 0 || notice.hidden) return null;

  return (
    <SectionCard elevated>
      <SectionCard.Header
        title={erasureRequestsHeadline(n)}
        right={
          <NoticeHeaderRight>
            <Badge label={String(n)} tone="warning" solid />
            <DismissNoticeButton onPress={notice.dismiss} what="clients asking to be deleted" />
          </NoticeHeaderRight>
        }
      />
      <SectionCard.Footer style={styles.footer}>
        <View style={styles.actions}>
          <Button
            label={ERASURE_COPY.review}
            variant="secondary"
            size="sm"
            accessibilityHint="Opens your clients, where you can answer each request"
            onPress={() => router.push(ERASURE_REQUESTS_HREF as Href)}
            testID="client-erasure-requests-review"
          />
        </View>
      </SectionCard.Footer>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  footer: { alignItems: 'flex-end', paddingTop: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
