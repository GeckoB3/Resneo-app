import { useMemo } from 'react';

import { CollectiveManagerPanel } from '@/components/linked/CollectiveManagerPanel';
import { CombinedPageMemberSummary } from '@/components/linked/CombinedPageMemberSummary';
import { ErrorState } from '@/components/ui/ErrorState';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { ApiError } from '@/lib/api/client';
import { fullMutualLinks } from '@/lib/linked/grants';
import { useCollectives } from '@/lib/queries/useCollectives';
import { useLinkedVenues } from '@/lib/queries/useLinkedVenues';

/**
 * The shared booking page, in Manage Collective (web `CombinedPageScopeContent`):
 * the host's manager inline, or the member's read-only summary. Loads the one
 * collective and the invitable links itself (web `useCollectiveManagement`),
 * so the screen only has to know which collective it is.
 */
export function CombinedPageScopeContent({
  collectiveId,
  onOpenManageCollective,
  onOpenLinkedVenues,
  onDissolved,
  peopleEditedBelow = false,
  onEditPeople,
  inManageCollective = false,
}: {
  collectiveId: string;
  /** Opens this venue's people (Team profiles) from the member's summary. */
  onEditPeople?: () => void;
  /** The screen edits this venue's people below the summary (its own page is resting). */
  peopleEditedBelow?: boolean;
  /** A member on shared services: Manage Collective, where Leave is (CQ-10.6). */
  onOpenManageCollective: () => void;
  /** A member of an older collective: Linked venues, as before. */
  onOpenLinkedVenues: () => void;
  /** Shown inside Manage Collective, so nothing needs to point there. */
  inManageCollective?: boolean;
  /** The host dissolved the collective from the Members tab. */
  onDissolved: () => void;
}) {
  const query = useCollectives();
  const linksQuery = useLinkedVenues();
  const collective = useMemo(
    () => (query.data?.collectives ?? []).find((c) => c.id === collectiveId) ?? null,
    [query.data?.collectives, collectiveId],
  );
  const eligibleLinks = useMemo(
    () => fullMutualLinks(linksQuery.data?.links ?? []),
    [linksQuery.data?.links],
  );

  if (query.isLoading) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <ErrorState
        message={query.error instanceof ApiError ? query.error.message : 'Could not load the shared booking page.'}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!collective) {
    return <ErrorState message="This collective could not be found. It may have been dissolved." />;
  }
  if (!collective.isHost) {
    return (
      <CombinedPageMemberSummary
        collective={collective}
        onOpenManageCollective={onOpenManageCollective}
        peopleEditedBelow={peopleEditedBelow}
        onEditPeople={onEditPeople}
        onOpenLinkedVenues={onOpenLinkedVenues}
      />
    );
  }
  return (
    <CollectiveManagerPanel
      collective={collective}
      eligibleLinks={eligibleLinks}
      onChanged={() => void query.refetch()}
      onDissolved={onDissolved}
      inManageCollective={inManageCollective}
    />
  );
}
