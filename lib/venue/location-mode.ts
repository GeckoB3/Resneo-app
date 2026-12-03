/**
 * Where a business sees its clients, and how much of its address the public sees (FR-4, review
 * 2 Dec 2026), as the web's `src/lib/venue/public-location.ts` and Settings, Profile have it.
 *
 * Sent to `PATCH /api/venue` as `location_mode` and `address_public`, with the address as its parts
 * (`address_parts`) so the server checks them against the mode. A web from before 2 Dec 2026
 * ignores all three (the body schema strips unknown fields) and saves the joined `address` as before.
 */

export const LOCATION_MODES = ['premises', 'mobile', 'online'] as const;
export type LocationMode = (typeof LOCATION_MODES)[number];
export type AddressPublic = 'full' | 'town';

export function normaliseLocationMode(value: unknown): LocationMode {
  return value === 'mobile' || value === 'online' ? value : 'premises';
}

export function normaliseAddressPublic(value: unknown): AddressPublic {
  return value === 'town' ? 'town' : 'full';
}

/** The three choices, word for word as the web's Settings, Profile shows them. */
export const LOCATION_MODE_CHOICES: readonly { value: LocationMode; label: string; hint: string }[] = [
  { value: 'premises', label: 'At my premises', hint: 'Clients come to you.' },
  {
    value: 'mobile',
    label: 'I travel to my clients',
    hint: 'Your booking page says "Comes to you" and shows your town, never your street.',
  },
  { value: 'online', label: 'Online only', hint: 'Your booking page says "Online" and shows no address.' },
];

export const LOCATION_MODE_LABEL = 'Where do you see clients?';
export const SHOW_TOWN_ONLY_LABEL = 'Show only my town on my booking page';
export const SHOW_TOWN_ONLY_HINT =
  'Clients see your town, but not your street or a map, on your booking page, in their messages and in calendar invites. Send them your full address yourself.';

/**
 * The address rule for a mode (the server's own, with its sentences): at premises street, town and
 * postcode; travelling, town and postcode; online, nothing. Null when the parts are enough.
 */
export function locationAddressProblem(
  mode: LocationMode,
  parts: { street?: string | null; town?: string | null; postcode?: string | null },
): string | null {
  const has = (v: string | null | undefined) => Boolean(v?.trim());
  if (mode === 'online') return null;
  if (mode === 'mobile') {
    return has(parts.town) && has(parts.postcode)
      ? null
      : 'Please enter the town or city and postcode you work around.';
  }
  return has(parts.street) && has(parts.town) && has(parts.postcode)
    ? null
    : 'Please enter street, town or city, and postcode for your business address.';
}

/** Which address fields the mode needs, for the field labels. */
export function requiredAddressFields(mode: LocationMode): { street: boolean; town: boolean; postcode: boolean } {
  if (mode === 'online') return { street: false, town: false, postcode: false };
  if (mode === 'mobile') return { street: false, town: true, postcode: true };
  return { street: true, town: true, postcode: true };
}
