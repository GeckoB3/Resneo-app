/**
 * Some fields open something under themselves as staff type: a client search lists its matches
 * there. Lifting such a field only just clear of the keyboard leaves the list behind it, so nobody
 * sees that there were matches (found on a phone, 22 Dec 2026). The field says how much room it
 * would like below; the keyboard-aware scroll body gives it as much as fits.
 */
const rooms = new WeakMap<object, number>();

export function askRoomBelow(field: object, room: number | undefined): void {
  if (room && room > 0) rooms.set(field, room);
  else rooms.delete(field);
}

export function roomBelow(field: object): number {
  return rooms.get(field) ?? 0;
}

/**
 * How far to scroll so the field clears the keyboard with its room below, without pushing the field
 * itself (and its label) off the top of the scroll body.
 */
export function liftFor(measured: {
  fieldTop: number;
  fieldHeight: number;
  keyboardTop: number;
  /** Gap always kept between the field and the keyboard. */
  clearance: number;
  /** What the field asked for. */
  room: number;
  /** The top edge of the scroll body, or null when it could not be measured. */
  viewTop: number | null;
  /** Space kept above the field, for its label. */
  labelRoom: number;
}): number {
  const overlap = measured.fieldTop + measured.fieldHeight + measured.clearance - measured.keyboardTop;
  if (measured.room <= 0 || measured.viewTop === null) return Math.max(0, overlap);
  const most = measured.fieldTop - measured.labelRoom - measured.viewTop;
  return Math.max(0, overlap, Math.min(overlap + measured.room, most));
}
