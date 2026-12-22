import { ErrorState } from '@/components/ui/ErrorState';
import { DetailSkeleton } from '@/components/ui/Skeletons';

/**
 * What a screen shows until its business loads: the skeleton, or, once the load has failed, the
 * reason and Try again. Several settings screens showed the skeleton for ever with no signal.
 */
export function ScreenWaiting({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  if (!failed) return <DetailSkeleton />;
  return (
    <ErrorState
      title="We could not load your business"
      message="Check your connection and try again."
      onRetry={onRetry}
    />
  );
}
