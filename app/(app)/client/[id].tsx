import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { ClientDetailView } from '@/components/clients/ClientDetailView';
import { Screen } from '@/components/ui/Screen';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { clientSplitHref } from '@/lib/navigation/split-view-links';
import { useIsSplitView } from '@/lib/responsive';

/**
 * A client's profile as a page of its own (phones, and tablets too narrow for two panes). A wide
 * tablet shows a client beside the Clients list instead (AP-12), so a link, a notification or a
 * rotation that lands here goes there, with the client chosen.
 */
export default function ClientDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const guestId = typeof id === 'string' ? id : undefined;
  const toSplit = useIsSplitView() && Boolean(guestId);

  useEffect(() => {
    if (toSplit && guestId) router.dismissTo(clientSplitHref(guestId));
  }, [toSplit, guestId, router]);

  if (toSplit) {
    return (
      <Screen padded={false}>
        <DetailSkeleton />
      </Screen>
    );
  }
  return <ClientDetailView guestId={guestId} />;
}
