import type { Href } from 'expo-router';

import { ADD_CALENDAR_ROUTE } from '@/lib/calendar/no-calendars-copy';
import type { SetupStatus } from '@/lib/queries/useSetupStatus';
import type { OpeningHours } from '@/types/venue';

/**
 * "Go live" in the app (AP-1, owner decision 5, review 2 Dec 2026). A business set up in the app
 * could never finish set-up: only the web wizard set `onboarding_completed`, so it stayed off the
 * marketplace, could not switch Checkout on and was sent back to the wizard on its first web visit.
 *
 * The bar is the web's: a profile (name and address, the server's `profile_complete`), opening
 * hours, and at least one calendar (`availability_set`). The setup status has no flag for opening
 * hours, so they are read from the venue (GET /api/venue `opening_hours`): at least one day open
 * with a period. The server makes the last check itself (PLAT-27 needs an ACTIVE calendar) and its
 * sentence is shown when it refuses.
 *
 * Pure, so the rules are tested without rendering the card (`components/today/GoLiveCard.tsx`).
 */

export type GoLiveItemKey = 'profile' | 'hours' | 'calendar';

export interface GoLiveItem {
  key: GoLiveItemKey;
  /** What is still to do, as a short instruction. */
  label: string;
  /** The app screen that does it. */
  route: Href;
}

export const GO_LIVE_ITEMS: Record<GoLiveItemKey, GoLiveItem> = {
  profile: {
    key: 'profile',
    label: 'Add your business name and address',
    route: '/manage/venue-profile',
  },
  hours: { key: 'hours', label: 'Set your opening hours', route: '/manage/hours' },
  calendar: { key: 'calendar', label: 'Add a calendar', route: ADD_CALENDAR_ROUTE as Href },
};

/** True when at least one day is open with a period (a week of closed days takes no bookings). */
export function hasOpeningHours(hours: OpeningHours | null | undefined): boolean {
  if (!hours || typeof hours !== 'object') return false;
  return Object.values(hours).some((day) => {
    if (!day || day.closed === true) return false;
    const periods = (day as { periods?: unknown }).periods;
    return Array.isArray(periods) && periods.length > 0;
  });
}

export interface GoLiveState {
  /** Shown at all: an admin whose business has not finished set-up. */
  show: boolean;
  /** What is still missing, in the order to do it. Empty when ready. */
  missing: GoLiveItem[];
  ready: boolean;
}

export function goLiveState(
  status: Pick<SetupStatus, 'is_admin' | 'onboarding_completed' | 'profile_complete' | 'availability_set'> | undefined,
  openingHours: OpeningHours | null | undefined,
): GoLiveState {
  if (!status || status.is_admin !== true || status.onboarding_completed !== false) {
    return { show: false, missing: [], ready: false };
  }
  const missing: GoLiveItem[] = [];
  if (!status.profile_complete) missing.push(GO_LIVE_ITEMS.profile);
  if (!hasOpeningHours(openingHours)) missing.push(GO_LIVE_ITEMS.hours);
  if (!status.availability_set) missing.push(GO_LIVE_ITEMS.calendar);
  return { show: true, missing, ready: missing.length === 0 };
}

/** The two currencies a business can take payments in (`PATCH /api/venue/onboarding` accepts these). */
export type GoLiveCurrency = 'GBP' | 'EUR';

export function normaliseCurrency(value: string | null | undefined): GoLiveCurrency {
  return value === 'EUR' ? 'EUR' : 'GBP';
}

/** "pounds (GBP)" / "euros (EUR)", for "Prices will be in ...". */
export function currencyWords(currency: GoLiveCurrency): string {
  return currency === 'EUR' ? 'euros (EUR)' : 'pounds (GBP)';
}

export function otherCurrency(currency: GoLiveCurrency): GoLiveCurrency {
  return currency === 'EUR' ? 'GBP' : 'EUR';
}

export const GO_LIVE_COPY = {
  readyTitle: "You're ready to take bookings",
  notReadyTitle: 'Get ready to take bookings',
  notReadyBody: 'Do these first, then you can go live:',
  readyBody: 'Going live finishes setting up your business, so clients can find you and book.',
  currencyLocked: "This can't be changed once you go live.",
  goLive: 'Go live',
  liveToast: "You're live. Clients can now book with you.",
  failed: 'We could not finish setting up. Please try again.',
  currencyFailed: 'We could not change the currency. Please try again.',
} as const;

export function pricesLine(currency: GoLiveCurrency): string {
  return `Prices will be in ${currencyWords(currency)}.`;
}

export function switchCurrencyLabel(currency: GoLiveCurrency): string {
  return `Use ${currencyWords(otherCurrency(currency))} instead`;
}
