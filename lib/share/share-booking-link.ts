import { Platform, Share } from 'react-native';

import { getWebUrl } from '@/lib/env';

/** Where booking pages live when the build names no web origin (never a dead address). */
const FALLBACK_WEB_ORIGIN = 'https://www.resneo.com';

/** The public booking page address for a slug. */
export function publicBookingUrl(slug: string): string {
  const origin = getWebUrl() || FALLBACK_WEB_ORIGIN;
  return `${origin}/book/${encodeURIComponent(slug)}`;
}

/** The words that go with the link, as the web's share panel says them. */
export function bookingLinkShareText(businessName: string | null | undefined): string {
  const name = businessName?.trim();
  return name ? `Book with ${name}` : 'Book online';
}

export type ShareOutcome = 'shared' | 'dismissed' | 'failed';

/**
 * Open the phone's share sheet with the booking link (web FR-7, the share panel's Share).
 *
 * iPhone takes the link as its own field, so apps that understand links get one. Android has no
 * link field: the link goes at the end of the message. Only a finished share counts as `shared`
 * (iPhone reports closing the sheet; Android cannot tell, so it always reads as shared).
 */
export async function shareBookingLink(
  url: string,
  businessName: string | null | undefined,
  platform: string = Platform.OS,
): Promise<ShareOutcome> {
  const text = bookingLinkShareText(businessName);
  const title = businessName?.trim() || undefined;
  try {
    const result =
      platform === 'ios'
        ? await Share.share({ message: text, url }, { subject: title })
        : await Share.share({ message: `${text}: ${url}`, title });
    return result.action === Share.dismissedAction ? 'dismissed' : 'shared';
  } catch {
    return 'failed';
  }
}

export const SHARE_FAILED_MESSAGE = 'We could not open sharing on this device. Use Copy link instead.';
