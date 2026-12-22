import { useCallback, useRef } from 'react';

import { ANY_AVAILABLE_PRACTITIONER_ID } from '@/types/appointment-catalog';
import { fillUnchosenChoices, offersService, type StoredPersonChoice } from '@/lib/booking/visit-people';
import type { AppointmentCatalogPractitioner } from '@/types/appointment-catalog';

/**
 * Who does each service of a visit, for the booking form: one choice fills the services that person
 * also does, and a visit that already has its time keeps its people when a service is added to it.
 */
export function useVisitPeopleChoices({
  people,
  isCollective,
  anyAllowed,
}: {
  people: readonly AppointmentCatalogPractitioner[] | undefined;
  isCollective: boolean;
  /** "Any available" is on, and the override is not. */
  anyAllowed: boolean;
}) {
  /** Who each service was with when staff went back to add to a visit that had its time. */
  const kept = useRef<ReadonlyMap<string, string> | null>(null);

  /** One person for everything stays one tap: a choice fills the other services not chosen yet. */
  const fillOthers = useCallback(
    (serviceIds: readonly string[], choices: readonly StoredPersonChoice[], changedIndex: number) =>
      fillUnchosenChoices({
        people: people ?? [],
        serviceIds,
        choices,
        changedIndex,
        isCollective,
        anyId: ANY_AVAILABLE_PRACTITIONER_ID,
        // As VisitPeopleStep offers it: on, more than one person, and no offering withholding it.
        anyOfferedFor: (serviceId) => {
          if (!anyAllowed) return false;
          const offering = (people ?? []).filter((p) => offersService(p, serviceId));
          return offering.length > 1 && !offering.some((p) => p.services.find((s) => s.id === serviceId)?.any_available === false);
        },
      }),
    [people, isCollective, anyAllowed],
  );

  /** Before asking again: each service's person as chosen ("any available" stays that). */
  const keepPeople = useCallback(
    (serviceIds: readonly string[], choices: readonly StoredPersonChoice[] | null, onePerson: string | undefined) => {
      kept.current = new Map(
        serviceIds.flatMap((id, i): [string, string][] => {
          const person = choices?.[i] ?? onePerson;
          return person ? [[id, person]] : [];
        }),
      );
    },
    [],
  );

  const forgetPeople = useCallback(() => {
    kept.current = null;
  }, []);

  /**
   * What the question opens on. A service that was in the visit has its person, who fills what they
   * also do, so adding one is a tap on Continue and not a new choice. Otherwise nobody is chosen.
   */
  const startingChoices = useCallback(
    (serviceIds: readonly string[], sameVisit: boolean): StoredPersonChoice[] => {
      const before = sameVisit ? kept.current : null;
      kept.current = null;
      const choices = serviceIds.map((id) => {
        const person = before?.get(id) ?? null;
        const stillOffers =
          person === ANY_AVAILABLE_PRACTITIONER_ID || (people ?? []).some((p) => p.id === person && offersService(p, id));
        return stillOffers ? person : null;
      });
      const first = choices.findIndex(Boolean);
      return first < 0 ? choices : fillOthers(serviceIds, choices, first);
    },
    [people, fillOthers],
  );

  return { fillOthers, keepPeople, forgetPeople, startingChoices };
}
