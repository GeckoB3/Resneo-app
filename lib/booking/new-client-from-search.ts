/**
 * "Add Sarah Jones as a new client" (UX audit AD-10): what was typed into the client search, as the
 * details of a new client, so nobody types a name or number twice.
 */
import { composeNationalAndCountry, nationalToE164, normalizeToE164, type CountryCode } from '@/lib/phone/e164';
import { splitGuestName } from '@/lib/validation/walk-in-guest';

export type NewClientSeed = {
  /** The row's words: "Add “Sarah Jones” as a new client". */
  label: string;
  fields: { first_name?: string; last_name?: string; phone?: string; email?: string };
};

/** Digits and the marks people put between them, with enough digits to be the start of a number. */
function looksLikePhone(text: string): boolean {
  return /^[\d\s()+.-]+$/.test(text) && text.replace(/\D/g, '').length >= 3;
}

/** "sarah jones" to "Sarah Jones". A name typed with any capital is kept as it was typed. */
function tidyName(text: string): string {
  const name = text.replace(/\s+/g, ' ').trim();
  if (name !== name.toLowerCase()) return name;
  return name.replace(/(^|[\s'-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
}

export function newClientFromSearch(search: string, country: CountryCode): NewClientSeed | null {
  const text = search.trim();
  if (!text) return null;
  if (looksLikePhone(text)) {
    const phone = text.startsWith('+')
      ? normalizeToE164(text) ?? text.replace(/[^\d+]/g, '')
      : nationalToE164(text, country) ?? composeNationalAndCountry(text, country);
    return { label: `Add a new client with ${text}`, fields: { phone } };
  }
  if (text.includes('@')) return { label: `Add a new client with ${text}`, fields: { email: text } };
  const name = tidyName(text);
  return { label: `Add “${name}” as a new client`, fields: splitGuestName(name) };
}
