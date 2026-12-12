/**
 * What Check your files says about where technical notes and alerts will go, with treatment records
 * on, off, or not known (an older server, or a plan without them). Kept identical in the web and the
 * app (`lib/import/notes-notice-copy.ts`). No em-dashes.
 */
export interface NotesKinds {
  /** A booking file maps colour or service notes. */
  notes: boolean;
  /** A client file maps alerts, allergies or medical notes. */
  alerts: boolean;
}

export function mappedNotesKinds(data: {
  files?: readonly { id: string; file_type?: string | null }[];
  mappings?: readonly { file_id: string; target_field: string | null; action?: string | null }[];
}): NotesKinds {
  const type = new Map((data.files ?? []).map((f) => [f.id, f.file_type]));
  const maps = (fileType: string, fields: readonly string[]) =>
    (data.mappings ?? []).some((m) => type.get(m.file_id) === fileType && m.action !== 'ignore' && fields.includes(m.target_field ?? ''));
  return { notes: maps('bookings', ['colour_notes', 'service_notes']), alerts: maps('clients', ['alerts']) };
}

export function notesNoticeTitle(kinds: NotesKinds): string {
  if (kinds.notes && kinds.alerts) return 'Alerts, colour notes and service notes';
  return kinds.alerts ? 'Alerts and allergies' : 'Colour and service notes';
}

export function notesNoticeLines(kinds: NotesKinds, records: 'on' | 'off' | 'unknown'): string[] {
  const out: string[] = [];
  if (kinds.notes) {
    out.push(
      records === 'on'
        ? 'Each past appointment with colour or service notes becomes a treatment record, so every client has their formula history. The notes are also kept on each booking as staff notes, which clients never see.'
        : records === 'off'
          ? 'Treatment records are switched off, so colour and service notes will only be kept on each booking as staff notes, which clients never see. Switch treatment records on first to give every client a formula history they can find in one place.'
          : "Colour and service notes will be kept on each booking as staff notes, which clients never see. If your business uses treatment records, an admin can switch them on first so each past appointment's notes become a treatment record.",
    );
  }
  if (kinds.alerts) {
    out.push(
      records === 'on'
        ? "Alerts and allergies will show above each client's bookings."
        : records === 'off'
          ? "Alerts and allergies will go in each client's Customer info note. Switch treatment records on first to show them above the client's bookings instead."
          : "Alerts and allergies will go in each client's Customer info note. Where treatment records are on, they show above the client's bookings instead.",
    );
  }
  return out;
}
