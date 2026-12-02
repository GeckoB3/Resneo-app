import type { PosCopyId } from '@/lib/pos/copy';

/**
 * The words for a visit's place in "Ready to check out" (`GET /api/venue/pos/queue`):
 * In progress, Completed, Arrived, or Finished for a visit whose time has passed, still owing, that
 * nobody marked Arrived or Started (web DD-13, Phase 1). A status this build does not know (a newer
 * server's) reads as Arrived, as it always did, rather than breaking the queue.
 */
export function queueStatusCopyId(status: unknown): PosCopyId {
  switch (status) {
    case 'started':
      return 'queue.status.started';
    case 'completed':
      return 'queue.status.completed';
    case 'ended':
      return 'queue.status.ended';
    default:
      return 'queue.status.arrived';
  }
}
