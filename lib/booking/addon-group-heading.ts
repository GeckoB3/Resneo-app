/**
 * A group holding one extra of its own name (web `addon-group-heading.ts`): an import makes one group
 * per extra, so the extras step read "Olaplex Treatment / Optional / Olaplex Treatment" (13 Dec
 * 2026). Such a group shows just the extra, and its "Optional" line is dropped, as one tick box says
 * it. A group that must be chosen keeps its "Choose 1".
 */
export function isLoneSameNameGroup(label: string, addons: readonly { name: string }[]): boolean {
  return addons.length === 1 && addons[0]!.name.trim().toLowerCase() === label.trim().toLowerCase();
}
