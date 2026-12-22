/**
 * Staff-first, adding someone else to a visit (web split-visit plan 6.2): who can still add
 * something, and what the visit has so far.
 */
import { addressExclusionLine, personFitsBusinesses } from '@/lib/booking/visit-people';
import type { AppointmentCatalogPractitioner } from '@/types/appointment-catalog';

export type VisitGroupSoFar = {
  /** Null for "Any available". */
  person: AppointmentCatalogPractitioner | null;
  services: { id: string; name: string }[];
};

/**
 * People who still offer something not in the visit and, on a collective, whose business shares an
 * address with every business already in it. Null before anyone has been chosen.
 */
export function nextVisitPerson(
  groups: readonly VisitGroupSoFar[],
  practitioners: readonly AppointmentCatalogPractitioner[],
  isCollective: boolean,
) {
  if (groups.length === 0) return null;
  const inVisit = new Set(groups.flatMap((g) => g.services.map((s) => s.id)));
  const venues = [
    ...new Set(groups.map((g) => g.person?.owning_venue_id ?? null).filter((v): v is string => Boolean(v))),
  ];
  const offering = practitioners.filter((p) => p.services.some((s) => !inVisit.has(s.id)));
  const fits = (p: AppointmentCatalogPractitioner) => !isCollective || personFitsBusinesses(p, venues);
  return {
    people: offering.filter(fits),
    visitLines: groups.flatMap((g) => g.services.map((s) => `${s.name} with ${g.person?.name ?? 'Any available'}`)),
    exclusionLine: addressExclusionLine(offering.filter((p) => !fits(p)).map((p) => p.name)),
  };
}
