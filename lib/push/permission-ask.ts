import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { Notifications } from '@/lib/push/notificationsModule';
import { isExpoGoClient } from '@/lib/push/runtime';

/**
 * Asking for notification permission with a reason first (web UX review AP-11).
 *
 * The app used to ask the OS question cold at first sign-in, at the same moment as the Tap to Pay
 * introduction. Staff now see a short sheet first ("Get new bookings and cancellations as they
 * happen"), and the OS question follows only from "Turn on notifications". "Not now" is
 * remembered for this person on this phone and the sheet comes back after
 * {@link ASK_AGAIN_AFTER_MS}; they can turn notifications on at any time from More.
 */
export const PUSH_ASK_COPY = {
  title: 'Get new bookings and cancellations as they happen',
  body: "We'll tell you on this phone when a client books, moves or cancels, so you never miss a change. You can change this at any time in More, under Push notifications.",
  turnOn: 'Turn on notifications',
  notNow: 'Not now',
} as const;

/** The same question for a client of a business (portal review, 20 Dec 2026). */
export const CUSTOMER_PUSH_ASK_COPY = {
  title: 'Get reminders and changes to your bookings',
  body: "We'll tell you on this phone when a booking is coming up, or when the business changes it. You can turn this off at any time in your phone's settings.",
  turnOn: 'Turn on notifications',
  notNow: 'Not now',
} as const;

/** How long "Not now" holds before the sheet is offered again. */
export const ASK_AGAIN_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

export type PushPermissionState = 'granted' | 'undetermined' | 'denied' | 'unavailable';

/** What the OS says now, without asking. `unavailable` off a device build (web, Expo Go). */
export async function pushPermissionState(): Promise<PushPermissionState> {
  if (Platform.OS === 'web' || isExpoGoClient() || !Notifications) return 'unavailable';
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (permission.status === 'granted') return 'granted';
    return permission.canAskAgain === false ? 'denied' : 'undetermined';
  } catch {
    return 'unavailable';
  }
}

function snoozeKey(userId: string): string {
  return `resneo_push_ask_not_now_${userId.replace(/[^a-zA-Z0-9_.-]/g, '_')}`;
}

/** True while this person's "Not now" still holds. A read failure counts as snoozed: never nag. */
export async function pushAskSnoozed(userId: string, now = Date.now()): Promise<boolean> {
  try {
    const raw = await SecureStore.getItemAsync(snoozeKey(userId));
    if (!raw) return false;
    const at = Number(raw);
    return Number.isFinite(at) && now - at < ASK_AGAIN_AFTER_MS;
  } catch {
    return true;
  }
}

export async function snoozePushAsk(userId: string, now = Date.now()): Promise<void> {
  try {
    await SecureStore.setItemAsync(snoozeKey(userId), String(now));
  } catch {
    // Worst case it is offered once more.
  }
}
