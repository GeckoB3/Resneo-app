import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { ClientDetailView } from '@/components/clients/ClientDetailView';
import { FocusOnChange, ListDetailSplit } from '@/components/layout/ListDetailSplit';
import { useIsSplitView } from '@/lib/responsive';

export const CLIENT_SPLIT_EMPTY_TEXT = 'Choose a client to see their details here.';

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Which client is open, for the Clients tab (AP-12).
 *
 * - On a phone (or a narrow tablet window) opening a client pushes `client/[id]`, as it always has.
 * - On a wide tablet it chooses the client, shown beside the list.
 * - `?openClient=<id>` (where `client/[id]` sends a link on a wide tablet) chooses that client once.
 * - Rotating from wide to narrow with a client open opens its page, so the choice is kept; the
 *   page sends it back here if the tablet turns wide again.
 */
export function useClientsSplit() {
  const router = useRouter();
  const split = useIsSplitView();
  const params = useLocalSearchParams<{ openClient?: string }>();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const openParam = typeof params.openClient === 'string' ? params.openClient : null;
  useEffect(() => {
    if (!openParam) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot deep-link consume, stripped below
    if (ID_RE.test(openParam)) setSelectedId(openParam);
    router.setParams({ openClient: undefined });
  }, [openParam, router]);

  const wasSplit = useRef(split);
  useEffect(() => {
    if (wasSplit.current && !split && selectedId) {
      router.push(`/client/${selectedId}` as Href);
      setSelectedId(null);
    }
    wasSplit.current = split;
  }, [split, selectedId, router]);

  const openGuest = useCallback(
    (guestId: string) => {
      if (split) setSelectedId(guestId);
      else router.push(`/client/${guestId}` as Href);
    },
    [split, router],
  );
  const clear = useCallback(() => setSelectedId(null), []);

  return { split, selectedId: split ? selectedId : null, openGuest, select: setSelectedId, clear };
}

type Props = {
  split: boolean;
  guestId: string | null;
  onSelect: (guestId: string) => void;
  onClear: () => void;
  /** The Clients list, unchanged. */
  children: ReactNode;
};

/** Clients on a wide tablet: the list on the left, the chosen client's profile on the right. */
export function ClientsSplitView({ split, guestId, onSelect, onClear, children }: Props) {
  return (
    <ListDetailSplit
      split={split}
      emptyDetailText={CLIENT_SPLIT_EMPTY_TEXT}
      detail={
        guestId ? (
          <FocusOnChange focusKey={guestId}>
            <ClientDetailView key={guestId} guestId={guestId} embedded onLeave={onClear} onOpenClient={onSelect} />
          </FocusOnChange>
        ) : null
      }>
      {children}
    </ListDetailSplit>
  );
}
