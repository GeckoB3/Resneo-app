/**
 * The words for erasure requests (web PLAT-30, 2026-12-01), the same as the web's
 * `ClientErasureRequests.tsx`. When a client deletes their ResNeo account, each business they
 * booked with is asked to delete their details; an admin answers with "Erase this client" or
 * "Keep their records" and a short reason.
 */

/** The longest reason the keep route takes. */
export const KEPT_NOTE_MAX = 500;

export const ERASURE_COPY = {
  boxIntro:
    'They deleted their ResNeo account and asked each business they booked with to delete their details. You decide: erase everything you hold about them, or keep their records if you must, for example treatment records you are required to keep.',
  stripTitle: 'This client has asked for their details to be deleted',
  stripBody: 'They deleted their ResNeo account. Erase everything you hold about them, or keep their records if you must.',
  adminOnly: 'An admin can erase this client or keep their records.',
  eraseLabel: 'Erase this client',
  eraseTitle: 'Erase this client?',
  keepLabel: 'Keep their records',
  keepTitle: 'Keep their records?',
  keepReasonLabel: 'Why you are keeping them',
  keepPlaceholder: 'For example: treatment records we must keep',
  review: 'Review',
  boxLabel: 'Clients who asked for their details to be deleted',
  failed: 'That did not work. Please try again.',
} as const;

/** "1 client has asked for their details to be deleted". */
export function erasureRequestsHeadline(n: number): string {
  return n === 1
    ? '1 client has asked for their details to be deleted'
    : `${n} clients have asked for their details to be deleted`;
}

/** "Asked on 1 December 2026", or nothing for a date that cannot be read. */
export function askedOnLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `Asked on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

/** What "Erase this client" removes, ending "This cannot be undone." */
export function eraseConfirmMessage(name: string): string {
  return (
    `This erases everything you hold about ${name}: their client record and contact details, notes, documents, ` +
    'forms and treatment records, and their name and contact details on their bookings and messages. ' +
    'Their bookings and payments stay, without their name, so your reports still add up.' +
    '\n\nThis cannot be undone.'
  );
}

/** Why "Keep their records" asks for a reason. */
export function keepPromptMessage(name: string): string {
  return (
    `You keep what you hold about ${name}. Say briefly why, for example treatment records you must keep by law. ` +
    'Your reason is saved with the request.'
  );
}

/** The toast after an answer. */
export function answeredToast(name: string, outcome: 'erased' | 'kept'): string {
  return outcome === 'erased' ? `${name} has been erased.` : `You are keeping ${name}'s records.`;
}
