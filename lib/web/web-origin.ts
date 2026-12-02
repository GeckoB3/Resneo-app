import { getWebUrl } from '@/lib/env';

/**
 * The web app's address when a build sets neither `EXPO_PUBLIC_WEB_URL` nor `EXPO_PUBLIC_API_URL`.
 * It used to be `https://reserve-ni.vercel.app`, the old project name, in several copies (AP-4,
 * review 2 Dec 2026). Every web link the app builds without a configured origin uses this one.
 */
export const WEB_ORIGIN_FALLBACK = 'https://www.resneo.com';

/** The web origin, with no trailing slash: the configured one, else {@link WEB_ORIGIN_FALLBACK}. */
export function webOrigin(): string {
  return getWebUrl() || WEB_ORIGIN_FALLBACK;
}
