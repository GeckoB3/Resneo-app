/** A key for a visit service line the sheet adds (moved out of ModifyBookingSheet.tsx, at its size limit). */
let visitLineSeq = 0;
export function nextVisitLineKey(): string {
  visitLineSeq += 1;
  return `visit-line-${visitLineSeq}`;
}
