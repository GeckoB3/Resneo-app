/**
 * Who a walk-in for "Any available" goes to (UX audit AD-3): somebody who is free now, asked of the
 * server person by person, rather than the first person on the list whatever they are doing.
 */
import { NOTICE_WARNING } from '@/lib/booking/tapped-time';

export type PersonNow = {
  id: string;
  name: string;
  free: boolean;
  /** The engine's reasons when not free. */
  warnings: string[];
  /** Set when even "Override availability" cannot book them now: the server's words. */
  refused: string | null;
};

export type FreeNowAnswer =
  | {
      kind: 'found';
      /** A person for each choice asked about, in order. */
      people: string[];
      /** Everyone asked about for the first open choice, for "Choose someone else". */
      asked: PersonNow[];
    }
  /** Nobody can take choice `index` now. The choices before it are settled in `people`. */
  | { kind: 'nobody'; index: number; people: string[]; asked: PersonNow[] };

export type SlotCheckAnswer = { ok: true; warnings: string[] } | { ok: false; error: string };

/** A walk-in starts now whatever notice the service asks for, so that alone never makes someone busy. */
export function blockingWarnings(warnings: readonly string[]): string[] {
  return warnings.filter((warning) => warning !== NOTICE_WARNING);
}

export async function findFreeNow({
  choices,
  candidatesFor,
  check,
}: {
  /** One entry for the whole visit, or one per service: a chosen person's id, or null for "any". */
  choices: readonly (string | null)[];
  /** Who may take choice `index`, given the people before it. */
  candidatesFor: (index: number, before: readonly string[]) => readonly { id: string; name: string }[];
  /** Whether the last of `people` can take their part now, given the people before them. */
  check: (people: readonly string[]) => Promise<SlotCheckAnswer>;
}): Promise<FreeNowAnswer> {
  const people: string[] = [];
  let firstAsked: PersonNow[] | null = null;
  for (let index = 0; index < choices.length; index += 1) {
    const chosen = choices[index];
    if (chosen) {
      people.push(chosen);
      continue;
    }
    const asked = await Promise.all(
      candidatesFor(index, people).map(async ({ id, name }): Promise<PersonNow> => {
        const answer = await check([...people, id]);
        if (!answer.ok) return { id, name, free: false, warnings: [], refused: answer.error };
        const warnings = blockingWarnings(answer.warnings);
        return { id, name, free: warnings.length === 0, warnings, refused: null };
      }),
    );
    firstAsked ??= asked;
    // The person already with the client keeps them when they can.
    const previous = people[people.length - 1];
    const pick = asked.find((p) => p.free && p.id === previous) ?? asked.find((p) => p.free);
    if (!pick) return { kind: 'nobody', index, people, asked };
    people.push(pick.id);
  }
  return { kind: 'found', people, asked: firstAsked ?? [] };
}

/** Who the walk-in went to, said on the confirm step. `asked`: it was for "Any available". */
export function walkInLine(names: readonly string[], asked: boolean): string | null {
  const people = [...new Set(names.filter(Boolean))];
  if (people.length === 0) return null;
  if (people.length === 1) {
    return asked ? `${people[0]} is free now, so this walk-in is with ${people[0]}.` : `This walk-in is with ${people[0]}.`;
  }
  const listed = `${people.slice(0, -1).join(', ')} and ${people[people.length - 1]}`;
  return asked ? `${listed} are free now, so this walk-in is with them.` : `This walk-in is with ${listed}.`;
}
