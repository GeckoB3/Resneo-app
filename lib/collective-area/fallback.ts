/**
 * Manage Collective for a host whose collective has nothing on the page yet (CQ-10.3, R2-21; web
 * `CollectiveAreaClient`'s fallback, 2026-10-26).
 *
 * The area reads its collective from the services' collective blocks (`areaCollective`). Those exist
 * only once something is parked or on the page, which needs two active venues: right after Create, or
 * after the only member leaves or declines, a host has none, and the screen said "No collective" with
 * no way to invite a venue or end it from the phone. The collectives list still names it, so the area
 * falls back to that: the live shared-services collective this venue hosts, or is a member of.
 */
import { areaCollective, type AreaCollective, type AreaService } from '@/lib/collective-area/model';
import type { CollectiveView } from '@/types/collectives';

export interface AreaCollectiveWithFallback extends AreaCollective {
  /** Read from the collectives list, not the services: nothing is on the page, or parked, yet. */
  noServices?: boolean;
  /** Active venues in it, the host included, when read from the list. */
  activeMemberCount?: number;
}

export function areaCollectiveWithFallback(
  services: readonly AreaService[],
  collectives: readonly CollectiveView[] | null | undefined,
): AreaCollectiveWithFallback | null {
  const fromServices = areaCollective(services);
  if (fromServices) return fromServices;
  // A member too: with nothing offered and nothing paused, its services carry no block either, and
  // Manage Collective is where it reads how it appears and leaves (UX audit CO-15).
  const mine = (collectives ?? []).find(
    (c) =>
      c.serviceModel === 'replicas' && c.status !== 'dissolved' && (c.isHost || c.myMembershipStatus === 'active'),
  );
  if (!mine) return null;
  const host = mine.members.find((m) => m.venueId === mine.hostVenueId);
  return {
    id: mine.id,
    name: mine.name,
    hostVenueName: host?.venueName ?? mine.name,
    isHost: mine.isHost,
    noServices: true,
    activeMemberCount: mine.activeMemberCount,
  };
}
