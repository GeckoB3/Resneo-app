/**
 * Who can be asked onto a shared booking page as it is started (web `StartSharedPage`'s `cannotAsk`;
 * UX audit CO-6).
 */
import { setupCopy } from '@/lib/linked/setup-copy';
import type { VenueLookupResponse } from '@/types/linked-venues';

export type SharedPagePerson =
  | { kind: 'business'; name: string; slug: string; note: string | null }
  | { kind: 'new'; name: string };

export const personKey = (p: SharedPagePerson) => (p.kind === 'business' ? `b:${p.slug}` : `n:${p.name.toLowerCase()}`);

type FoundBusiness = Extract<VenueLookupResponse, { found: true }>;

/** Why a business found by the search cannot be on the page, or null when it can be asked. */
export function cannotAsk(found: FoundBusiness): string | null {
  if (found.collective?.standing === 'blocked') {
    return found.collective.reason ?? found.reason ?? setupCopy('join.block.unknown');
  }
  if (found.link?.state === 'not_full') return setupCopy('together.start.narrowLink', { venue: found.name });
  // A business already linked is not "eligible" for another link, and can still be asked.
  if (!found.eligible && !found.link) return found.reason ?? setupCopy('join.block.unknown');
  return null;
}
