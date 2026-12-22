/**
 * The follow-on step's visit and questions (web follow-on plan 4.1), as the web's `followOnState`.
 */
import type { FollowOnStepSection } from '@/components/booking-wizard/FollowOnStep';
import { followOnQuestions, insertFollowOnPicks, type CatalogFollowOnGroup } from '@/lib/follow-ons/rules';

/**
 * The visit with the picks in place (R5) and the questions to show, re-asked until it settles so a
 * pick that raises its own question adds it (R6). A question already answered by a service ticked
 * before the step is not shown (R8).
 */
export function followOnVisit({
  groups,
  base,
  picks,
  bookable,
  nameOf,
}: {
  groups: readonly CatalogFollowOnGroup[];
  base: readonly string[];
  picks: Readonly<Record<string, readonly string[]>>;
  bookable: (serviceId: string) => boolean;
  nameOf: (serviceId: string) => string | null;
}): { visit: string[]; sections: FollowOnStepSection[] } {
  let visit = [...base];
  let questions = followOnQuestions({ groups, visitServiceIds: visit, bookable });
  for (let round = 0; round < 6; round += 1) {
    const list = questions.flatMap((q) =>
      (picks[q.group.id] ?? [])
        .filter((id) => !base.includes(id))
        .map((serviceId) => ({ serviceId, afterServiceId: q.afterServiceId, groupId: q.group.id })),
    );
    const next = insertFollowOnPicks(base, list, groups);
    if (next.length === visit.length && next.every((id, k) => id === visit[k])) break;
    visit = next;
    questions = followOnQuestions({ groups, visitServiceIds: visit, bookable });
  }
  const sections = questions
    .filter((q) => !q.chosen.some((id) => base.includes(id)))
    .map((q) => {
      const picked = new Set(picks[q.group.id] ?? []);
      return {
        question: q,
        options: q.group.offered_service_ids.filter(
          (id) =>
            !q.group.trigger_service_ids.includes(id) &&
            ((picked.has(id) && visit.includes(id)) || q.choices.includes(id)),
        ),
        askedBecause: q.group.trigger_service_ids.some((id) => base.includes(id)) ? null : nameOf(q.afterServiceId),
      };
    });
  return { visit, sections };
}

/**
 * "Goes well with Colour: Blow dry, Treatment" for a visit whose services raise a question, or null.
 * An offer, never a step staff have to get past (UX audit AD-2).
 */
export function followOnSuggestion(
  sections: readonly FollowOnStepSection[],
  nameOf: (serviceId: string) => string | null,
): string | null {
  const section = sections.find((s) => s.options.length > 0);
  if (!section) return null;
  const trigger = nameOf(section.question.afterServiceId);
  const names = section.options.map(nameOf).filter((name): name is string => Boolean(name));
  if (names.length === 0) return null;
  const listed = names.length > 3 ? `${names.slice(0, 3).join(', ')} and more` : names.join(', ');
  return trigger ? `Goes well with ${trigger}: ${listed}` : `Goes well with this: ${listed}`;
}
