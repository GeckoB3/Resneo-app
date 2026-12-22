import { GoLiveCard } from '@/components/today/GoLiveCard';
import { SetupChecklistCard } from '@/components/today/SetupChecklistCard';
import { useSetupStatus } from '@/lib/queries/useSetupStatus';
import { useStaffMe } from '@/lib/queries/useStaffMe';

/**
 * One set-up card on Today (UX audit AS-1). Until the business is live that is Go live, which lists
 * what is left to do; the checklist ("What's next") takes its place afterwards. The two were stacked
 * with different lists, so it was unclear which one to follow.
 */
export function SetupCards() {
  const isAdmin = useStaffMe().data?.staff?.role === 'admin';
  const status = useSetupStatus(isAdmin).data;
  const beforeLive = status?.is_admin === true && status.onboarding_completed === false;
  return (
    <>
      <GoLiveCard />
      {beforeLive ? null : <SetupChecklistCard />}
    </>
  );
}
