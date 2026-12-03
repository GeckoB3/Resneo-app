/**
 * The Support screen's words, matching the web's (`src/lib/support/support-copy.ts`, HF-7): the
 * urgent category, the reference the web answers with, and the reply promise. Found missing on a
 * phone, 3 Dec 2026: the app had no urgent path and threw the reference away.
 */
export type SupportCategory = 'general' | 'billing' | 'technical' | 'feature_request' | 'urgent';

export const SUPPORT_CATEGORY_OPTIONS: { value: SupportCategory; label: string }[] = [
  { value: 'general', label: 'General' },
  { value: 'billing', label: 'Billing' },
  { value: 'technical', label: 'Technical' },
  { value: 'feature_request', label: 'Feature' },
  { value: 'urgent', label: 'Urgent' },
];

export const SUPPORT_URGENT_HINT = 'Urgent: clients cannot book or pay. It reaches our team flagged as urgent.';

export const SUPPORT_REPLY_PROMISE = 'We usually reply within 24 hours.';

/** What `POST /api/venue/support` answers; an older web sends neither field. */
export type SupportSent = { reference: string | null; acknowledged: boolean; urgent: boolean };

export function supportSentFrom(body: unknown, category: SupportCategory): SupportSent {
  const b = (body && typeof body === 'object' ? body : {}) as { reference?: unknown; acknowledged?: unknown };
  return {
    reference: typeof b.reference === 'string' && b.reference.trim() ? b.reference.trim() : null,
    acknowledged: b.acknowledged === true,
    urgent: category === 'urgent',
  };
}

/** The lines under "Message sent", as the web shows them. */
export function supportSentLines(sent: SupportSent): { reference: string | null; body: string; urgent: string | null } {
  return {
    reference: sent.reference ? `Your reference is ${sent.reference}.` : null,
    body: `${sent.acknowledged ? 'We have emailed this reference to you too. ' : ''}${SUPPORT_REPLY_PROMISE}`,
    urgent: sent.urgent ? 'You marked this as urgent, so it reaches our team flagged as urgent.' : null,
  };
}
