/**
 * What a service is to a venue collective, in the Services screen's words (web W5/W12, 2026-09).
 *
 * Since web moved collectives to shared services, GET /api/venue/appointment-services may add a
 * `collective` block to each service:
 *
 * - `master`   the host's own service, on the collective page. Saving it updates every venue.
 * - `replica`  a member's copy of a host service. The host owns everything except which of the
 *              member's calendars offer it; the server refuses any other change
 *              (409 `COLLECTIVE_MANAGED_SERVICE`).
 * - `retired`  a copy of a service the host took off the page. It takes no new bookings.
 * - `parked`   the venue's own service, not on the page. Nobody can book it (409
 *              `COLLECTIVE_SERVICE_PARKED` on create), unless the block says `held_back: false`:
 *              until clients can book the venue on the page, it takes bookings as usual (web CO-1,
 *              2026-12-21). It stays the venue's to edit.
 *
 * Absent at a venue outside a shared-services collective, which keeps today's behaviour.
 * @see Docs/MOBILE_API.md (web), "Venue collectives: what changes for the app"
 */
import type { BadgeTone } from '@/components/ui/Badge';
import { areaCopy, formatVenueList } from '@/lib/collective-area/copy';
import type { ManagedService, ServiceCollectiveBlock } from '@/types/services-manage';

export function collectiveBlockOf(service: Pick<ManagedService, 'collective'>): ServiceCollectiveBlock | null {
  return service.collective ?? null;
}

/** The host owns this service: the venue only chooses which of its calendars offer it. */
export function isManagedByHost(service: Pick<ManagedService, 'collective'>): boolean {
  const role = service.collective?.role;
  return role === 'replica' || role === 'retired';
}

/** The venue's own service, not on the page, whether or not it still takes bookings. */
export function isParked(service: Pick<ManagedService, 'collective'>): boolean {
  return service.collective?.role === 'parked';
}

/** Parked and refusing bookings. A server from before `held_back` holds every parked service back. */
export function isHeldBack(service: Pick<ManagedService, 'collective'>): boolean {
  return isParked(service) && service.collective?.held_back !== false;
}

export interface CollectiveBadge {
  label: string;
  tone: BadgeTone;
}

/** The one badge a service row shows for its collective role, or null outside a collective. */
export function collectiveBadge(service: Pick<ManagedService, 'collective'>): CollectiveBadge | null {
  const block = service.collective;
  if (!block) return null;
  switch (block.role) {
    case 'master':
      return { label: 'Collective', tone: 'brand' };
    case 'replica':
      return { label: `From ${block.host_venue_name}`, tone: 'brand' };
    case 'retired':
      return { label: 'Retired', tone: 'neutral' };
    case 'parked':
      return isHeldBack(service)
        ? { label: areaCopy('common.pill.parked'), tone: 'warning' }
        : { label: areaCopy('common.pill.notOnPage'), tone: 'neutral' };
    default:
      return null;
  }
}

/**
 * A page service, or a member's copy of one, that is switched off (web CQ-13): nobody can book it at
 * any venue, so "up to date" would be the wrong news and the card says it is switched off instead.
 */
export function isSwitchedOffOnPage(service: Pick<ManagedService, 'collective' | 'is_active'>): boolean {
  const role = service.collective?.role;
  return service.is_active === false && (role === 'master' || role === 'replica');
}

/** How the copies are doing, as a short badge, when there is something to say. */
export function collectiveStatusBadge(service: Pick<ManagedService, 'collective' | 'is_active'>): CollectiveBadge | null {
  const block = service.collective;
  if (!block || block.role === 'parked' || block.role === 'retired') return null;
  // Switched off, the copies' state is beside the point: the card says it is switched off (CQ-13).
  if (isSwitchedOffOnPage(service)) return null;
  switch (block.status) {
    case 'setting_up':
      return { label: 'Setting up', tone: 'neutral' };
    case 'updating':
      return { label: 'Updating', tone: 'neutral' };
    case 'failed':
      return { label: 'Could not update', tone: 'danger' };
    case 'paused':
      return { label: 'Paused', tone: 'neutral' };
    case 'hidden': {
      const venues = [...new Set(block.hidden_reasons.map((r) => r.venue_name))];
      const staffOnly = block.hidden_reasons.some((r) => r.reason === 'staff_only');
      return {
        label: !staffOnly && venues.length === 1 ? `Hidden at ${venues[0]}` : 'Hidden',
        tone: 'warning',
      };
    }
    default:
      return null;
  }
}

/**
 * The sentences under an expanded row: what the venue may do, and why guests may not book.
 * `memberVenueNames` names the other venues in the host's switched-off line (CQ-13).
 */
export function collectiveServiceLines(
  service: Pick<ManagedService, 'collective' | 'is_active'>,
  opts: { memberVenueNames?: readonly string[] } = {},
): string[] {
  const block = service.collective;
  if (!block) return [];
  const host = block.host_venue_name;
  const collective = block.collective_name;
  const lines: string[] = [];
  switch (block.role) {
    case 'master':
      lines.push(`This service is on the ${collective} page. Saving it updates it at every business.`);
      break;
    case 'replica':
      lines.push(
        `${host} manages this service for ${collective}. You choose which of your calendars offer it. For anything else, ask ${host}.`,
      );
      break;
    case 'retired':
      lines.push(
        `${host} took this off the ${collective} page. It takes no new bookings, and bookings already made are not changed.`,
      );
      break;
    case 'parked':
      // The host's own parked service is a service it has not put on the page yet; a member's is
      // parked until it leaves (web `svc.card.parked`, read from `venue_role`, 2026-09-19).
      if (!isHeldBack(service)) {
        lines.push(areaCopy('svc.card.notOnPageYet', { collective }));
        break;
      }
      lines.push(
        block.venue_role === 'host'
          ? `Parked while ${collective} is live. Put it on the page to take bookings for it.`
          : `Parked while your business is part of ${collective}: nobody can book it, your team included. Bookings already made are not changed. It is bookable again if you leave.`,
      );
      break;
  }
  if (isSwitchedOffOnPage(service)) {
    // In place of how the copies are doing (web `CollectiveServicePills`, CQ-13).
    lines.push(
      block.role === 'master'
        ? areaCopy('svc.card.inactiveOffered', {
            collective,
            venueList: formatVenueList([...(opts.memberVenueNames ?? [])]) || 'the other businesses',
          })
        : areaCopy('svc.member.switchedOff', { host }),
    );
    return lines;
  }
  if (block.role !== 'parked' && block.status_reason) lines.push(block.status_reason);
  return lines;
}

export interface VenueCollective {
  id: string;
  name: string;
  hostVenueName: string;
  isHost: boolean;
  /** Services off the page are parked already, not only once clients can book the venue on it. */
  heldBack: boolean;
}

/**
 * The collective this venue is in, as the services themselves report it (web
 * `AppointmentServicesView`'s `collective`). The block's own `venue_role` says which side this
 * venue is on; guessing from the roles is kept only for an older server that does not send it.
 */
export function venueCollectiveOf(services: readonly Pick<ManagedService, 'collective'>[]): VenueCollective | null {
  const block = services.find((s) => s.collective)?.collective ?? null;
  if (!block) return null;
  const roles = new Set(services.map((s) => s.collective?.role).filter(Boolean));
  return {
    id: block.collective_id,
    name: block.collective_name,
    hostVenueName: block.host_venue_name,
    isHost: block.venue_role ? block.venue_role === 'host' : roles.has('master') || !roles.has('replica'),
    heldBack: block.held_back !== false,
  };
}

/**
 * What a member admin's service row offers its host (web "Suggest to {host}", contract 10, N25): a
 * parked service can be suggested, and once suggested, while the host has not answered, the row says
 * so instead of offering the button again. Null for anything else: a host, a staff member, or a
 * service already on the page.
 */
export function suggestActionFor(
  service: Pick<ManagedService, 'id' | 'collective'>,
  opts: { isAdmin: boolean; collective: VenueCollective | null; suggestedIds: ReadonlySet<string> },
): { label: string; canSuggest: boolean } | null {
  const { collective } = opts;
  if (!opts.isAdmin || !collective || collective.isHost || !isParked(service)) return null;
  return opts.suggestedIds.has(service.id)
    ? { label: areaCopy('svc.member.card.suggested', { host: collective.hostVenueName }), canSuggest: false }
    : { label: areaCopy('svc.member.card.suggest', { host: collective.hostVenueName }), canSuggest: true };
}
