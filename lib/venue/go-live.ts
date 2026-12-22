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
 * Something to book (`guest_booking_ready`) is asked for too, but does not hold the button back
 * (UX audit AS-1): the message used to say "Clients can now book with you" over an empty page.
 *
 * Pure, so the rules are tested without rendering the card (`components/today/GoLiveCard.tsx`).
 */

export type GoLiveItemKey = 'profile' | 'hours' | 'calendar' | 'bookable';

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
  // The services screen's own set-up, as the checklist's "Add your services" opens it.
  bookable: { key: 'bookable', label: 'Add your first service', route: '/manage/services?setup=ai' as Href },
};

/** The same row for a business that takes bookings for something other than services. */
const BOOKABLE_BY_MODEL: Record<string, Pick<GoLiveItem, 'label' | 'route'>> = {
  class_session: { label: 'Add your first class', route: '/classes' },
  event_ticket: { label: 'Add your first event', route: '/events' },
  resource_booking: { label: 'Add your first resource', route: '/resources' },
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
  /** What is still missing, in the order to do it. */
  missing: GoLiveItem[];
  /** The Go live button can be pressed: at most something to book is missing. */
  ready: boolean;
  /** Clients would find something to book. */
  bookable: boolean;
}

export function goLiveState(
  status:
    | Pick<
        SetupStatus,
        'is_admin' | 'onboarding_completed' | 'profile_complete' | 'availability_set' | 'guest_booking_ready' | 'booking_model'
      >
    | undefined,
  openingHours: OpeningHours | null | undefined,
): GoLiveState {
  if (!status || status.is_admin !== true || status.onboarding_completed !== false) {
    return { show: false, missing: [], ready: false, bookable: status?.guest_booking_ready !== false };
  }
  const missing: GoLiveItem[] = [];
  if (!status.profile_complete) missing.push(GO_LIVE_ITEMS.profile);
  if (!hasOpeningHours(openingHours)) missing.push(GO_LIVE_ITEMS.hours);
  if (!status.availability_set) missing.push(GO_LIVE_ITEMS.calendar);
  const ready = missing.length === 0;
  const bookable = status.guest_booking_ready !== false;
  if (!bookable) missing.push({ ...GO_LIVE_ITEMS.bookable, ...BOOKABLE_BY_MODEL[status.booking_model ?? ''] });
  return { show: true, missing, ready, bookable };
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
  nearlyTitle: 'One more thing before you go live',
  currencyLocked: "This can't be changed once you go live.",
  goLive: 'Go live',
  liveTitle: "You're live",
  liveBody: 'Clients can now book with you. Put your link in your social media bio, or send it to a client.',
  copyLink: 'Copy link',
  openPage: 'Open my page',
  linkCopied: 'Booking link copied.',
  done: 'Done',
  failed: 'We could not finish setting up. Please try again.',
  currencyFailed: 'We could not change the currency. Please try again.',
} as const;

/** "Add your first service" as the reason: "Add a service first, so there is something to book." */
const NOTHING_TO_BOOK: Record<string, string> = {
  bookable: 'a service',
  class_session: 'a class',
  event_ticket: 'an event',
  resource_booking: 'a resource',
};

function thingToAdd(bookingModel: string | null | undefined): string {
  return NOTHING_TO_BOOK[bookingModel ?? ''] ?? NOTHING_TO_BOOK.bookable!;
}

/** Ready but for something to book. The button stays: it is their choice. */
export function nearlyReadyBody(bookingModel: string | null | undefined): string {
  return `Add ${thingToAdd(bookingModel)} first, so there is something to book.`;
}

/** After going live with nothing to book yet. */
export function liveButEmptyBody(bookingModel: string | null | undefined): string {
  return `Your booking page is open, but it is empty. Add ${thingToAdd(bookingModel)} so there is something to book, then share your link.`;
}

export function pricesLine(currency: GoLiveCurrency): string {
  return `Prices will be in ${currencyWords(currency)}.`;
}

export function switchCurrencyLabel(currency: GoLiveCurrency): string {
  return `Use ${currencyWords(otherCurrency(currency))} instead`;
}
