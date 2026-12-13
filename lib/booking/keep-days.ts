/**
 * The days `keep` says yes to, asked a few at a time so a month does not send thirty requests at
 * once (web `keepDays` in `appointment-flow/month-asks.ts`, PB-7, 13 Dec 2026).
 */
export async function keepDays(
  days: Iterable<string>,
  keep: (day: string) => Promise<boolean>,
  atOnce = 4,
): Promise<string[]> {
  const list = [...new Set(days)].sort();
  const kept: string[] = [];
  for (let i = 0; i < list.length; i += atOnce) {
    const part = list.slice(i, i + atOnce);
    const answers = await Promise.all(part.map((day) => keep(day)));
    part.forEach((day, j) => {
      if (answers[j]) kept.push(day);
    });
  }
  return kept;
}

/**
 * A visit with a person per service and more than one person: the chain the month asks each day
 * about. The month route only knows one length and one person, so it can show a day green when the
 * people are not free one after the other. Null for anything else, whose month already answers.
 */
export function visitDayChain<T>(
  chain: readonly T[] | null,
  perServiceActive: boolean,
  people: readonly (string | null)[] | null,
): readonly T[] | null {
  if (!chain || chain.length < 2 || !perServiceActive || !people) return null;
  if (people.some((p) => !p) || new Set(people).size < 2) return null;
  return chain;
}
