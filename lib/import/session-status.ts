/**
 * How the import hub shows each past import, as the web's `ImportHub` does: the status pill,
 * the counts line, which actions apply, and the wizard's step routes.
 */
import type { Href } from 'expo-router';

import type { BadgeTone } from '@/components/ui/Badge';

export type ImportStepKey = 'upload' | 'map' | 'review' | 'references' | 'validate' | 'importing';

/** The six steps, in the web's order and with its labels. */
export const IMPORT_STEPS: { key: ImportStepKey; label: string }[] = [
  { key: 'upload', label: 'Upload' },
  { key: 'map', label: 'Map' },
  { key: 'review', label: 'Review' },
  { key: 'references', label: 'Check your services' },
  { key: 'validate', label: 'Check your files' },
  { key: 'importing', label: 'Import' },
];

export const IMPORT_HUB_ROUTE = '/import' as Href;

/** The plain report of an import (web review B15). */
export function importReportRoute(sessionId: string): Href {
  return `/import/${encodeURIComponent(sessionId)}/report` as Href;
}

export function importStepRoute(sessionId: string, step: ImportStepKey): Href {
  return `/import/${encodeURIComponent(sessionId)}/${step}` as Href;
}

/** The fields of a session row the hub reads. */
export interface HubSession {
  status: string;
  undone_at: string | null;
  undo_available_until?: string | null;
  undo_incomplete?: boolean;
  undo_allowed?: boolean;
  undo_kind?: string;
}

/** Statuses still being set up: Continue opens the Upload step. */
const IN_PROGRESS = ['uploading', 'mapping', 'validating', 'ready'];

export function statusTone(session: HubSession): BadgeTone {
  if (session.undone_at) return 'danger';
  if (session.status === 'complete') return 'success';
  if (session.status === 'failed') return 'danger';
  if ([...IN_PROGRESS, 'importing'].includes(session.status)) return 'brand';
  return 'neutral';
}

/** The pill's words, as the web hub words them (web `hub-status.ts`; review U12, U18). */
export function statusLabel(session: HubSession): string {
  if (session.undone_at || session.status === 'undone') return 'Undone';
  if (session.status === 'importing') return session.undo_kind === 'stalled' ? 'Stopped part way' : 'Running';
  const words: Record<string, string> = {
    uploading: 'Setting up',
    mapping: 'Setting up',
    validating: 'Checking your files',
    ready: 'Ready to approve',
    complete: 'Finished',
    failed: 'Stopped part way',
  };
  return words[session.status] ?? session.status.replace(/_/g, ' ');
}

export function canContinue(session: HubSession): boolean {
  return IN_PROGRESS.includes(session.status);
}

/** Where Continue opens (web review U2): a checked import goes back to Check your files. */
export function continueStep(session: HubSession): ImportStepKey {
  return ['validating', 'ready'].includes(session.status) ? 'validate' : 'upload';
}

export function canResume(session: HubSession): boolean {
  return session.status === 'importing';
}

/** Report is offered on every complete import, as the web does. */
export function isComplete(session: HubSession): boolean {
  return session.status === 'complete';
}

/**
 * Whether to offer Undo: the server says, by the rule Undo itself uses (web undo-allowed.ts). That
 * covers a failed import that wrote rows, finishing an Undo that stopped part way, and a stalled
 * import ("Stop and undo"), and never an import past its 24 hours (web review P1, P6, B5). An older
 * server that does not say falls back to a complete import with a window still open.
 */
export function canUndo(session: HubSession, now: Date = new Date()): boolean {
  if (typeof session.undo_allowed === 'boolean') return session.undo_allowed;
  if (session.status !== 'complete' || session.undone_at || !session.undo_available_until) return false;
  return new Date(session.undo_available_until).getTime() > now.getTime();
}

/** The Undo button's words: a stalled import is stopped first. */
export function undoLabel(session: HubSession): string {
  return session.undo_kind === 'stalled' ? 'Stop and undo' : 'Undo';
}

/** "12 Jun 2026, 14:30", as the web formats these dates. */
export function formatImportDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** "3 clients, 5 bookings" for a finished import, in the venue's own word for a client. */
export function importedCountsLine(
  session: { imported_clients?: number | null; imported_bookings?: number | null },
  clientLabel: string,
): string {
  const clients = session.imported_clients ?? 0;
  const bookings = session.imported_bookings ?? 0;
  const word = clientLabel.trim().toLowerCase() || 'client';
  return `${clients} ${clients === 1 ? word : `${word}s`}, ${bookings} ${bookings === 1 ? 'booking' : 'bookings'}`;
}
