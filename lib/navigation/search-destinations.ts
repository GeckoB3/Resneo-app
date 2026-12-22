import { LIST_GROUPS, type Destination } from '@/lib/navigation/more-destinations';

/**
 * Finding a screen on the More tab by typing (UX audit AS-10): the name, the line under it, the
 * section it is in, and the everyday words kept on each destination (`Destination.keywords`), so
 * "holiday" finds Calendar availability and "no-show fee" finds Services. Ask ResNeo answers how
 * to do something; this opens the place to do it.
 */

/** Words people type around the thing they want: "add a day off" is about "day off". */
const FILLER = new Set(['a', 'an', 'the', 'my', 'our', 'to', 'how', 'do', 'i', 'add', 'change', 'edit', 'find', 'for', 'of', 'and']);

/** Lower case, with hyphens and punctuation read as spaces: "No-show fee" is three words. */
function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** The words that must all be found. "holidays" also finds "holiday". */
function searchWords(term: string): string[] {
  const all = wordsOf(term);
  const meant = all.filter((w) => !FILLER.has(w));
  return (meant.length > 0 ? meant : all).map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));
}

const GROUP_TITLES = new Map(LIST_GROUPS.map((g) => [g.key, g.title]));

/**
 * The destinations that answer what was typed, the closest first: by name, then by an everyday
 * word, then by the line under it or its section. Empty for an empty search.
 */
export function searchDestinations(destinations: readonly Destination[], term: string): Destination[] {
  const wanted = searchWords(term);
  if (wanted.length === 0) return [];
  const found: { dest: Destination; rank: number }[] = [];
  for (const dest of destinations) {
    const name = wordsOf(dest.label);
    const named = [...name, ...(dest.keywords ?? []).flatMap(wordsOf)];
    const all = [...named, ...wordsOf(dest.hint), ...wordsOf(GROUP_TITLES.get(dest.group) ?? '')];
    const inWords = (words: string[]) => wanted.every((w) => words.some((x) => x.startsWith(w)));
    if (inWords(name)) found.push({ dest, rank: 0 });
    else if (inWords(named)) found.push({ dest, rank: 1 });
    else if (inWords(all)) found.push({ dest, rank: 2 });
  }
  // A stable sort: within a rank, the order the tab lists them in.
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.dest);
}
