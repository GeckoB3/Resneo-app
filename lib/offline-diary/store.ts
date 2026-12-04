/**
 * Where the offline diary lives (AP-7): an encrypted file per signed-in person and site, with
 * the key in SecureStore.
 *
 * - The key: 256 random bits made once per install by `expo-crypto`, kept in SecureStore (the
 *   iOS Keychain, this device only; the Android Keystore). Never in the file, never backed up
 *   with it.
 * - The data: AES-256-GCM over the snapshot's JSON, in `offline-diary/` under the app's
 *   documents folder. One file per person and site, so another login or another site can never
 *   read it; the person and site are also checked inside the decrypted copy.
 * - Gone: on sign-out (every file and the key), on a site switch (the departing site's file), and
 *   when a copy older than 48 hours is found.
 *
 * Every operation runs one at a time, and a save that was waiting when a clear ran is dropped, so
 * a sign-out can never be followed by a save that brings the diary back.
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { getOfflineDiaryCipher } from '@/lib/offline-diary/cipher';
import {
  isOfflineDiaryExpired,
  isOfflineDiarySnapshot,
  type OfflineDiarySnapshot,
} from '@/lib/offline-diary/snapshot';

export const OFFLINE_DIARY_KEY_NAME = 'resneo_offline_diary_key_v1';
const DIR_NAME = 'offline-diary/';
const KEY_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** The site segment for a chosen site id, or the home site. */
export function offlineDiarySiteKey(chosenSiteId: string | null): string {
  return chosenSiteId ?? 'home';
}

function safe(part: string): string {
  return part.replace(/[^A-Za-z0-9-]/g, '_');
}

function directory(): string | null {
  const base = FileSystem.documentDirectory;
  return base ? `${base}${DIR_NAME}` : null;
}

/** The file name for one person and site. */
export function offlineDiaryFileName(userId: string, siteKey: string): string {
  return `${safe(userId)}__${safe(siteKey)}.enc`;
}

/**
 * This build can keep the offline diary: a phone (not the web), a documents folder, and the native
 * encryption `expo-crypto` brings. False on 1.3.1 and older store builds, which an over-the-air
 * update still reaches; there nothing is fetched or saved for it, and offline says so plainly.
 */
export function isOfflineDiarySupported(): boolean {
  return Platform.OS !== 'web' && directory() !== null && getOfflineDiaryCipher() !== null;
}

const supported = isOfflineDiarySupported;

let queue: Promise<unknown> = Promise.resolve();
/** Bumped by every clear: a save queued before it is dropped. */
let generation = 0;

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function readKey(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(OFFLINE_DIARY_KEY_NAME, KEY_OPTIONS);
  } catch {
    return null;
  }
}

async function keyForWriting(): Promise<string | null> {
  const existing = await readKey();
  if (existing) return existing;
  const cipher = getOfflineDiaryCipher();
  if (!cipher) return null;
  const key = await cipher.generateKey();
  await SecureStore.setItemAsync(OFFLINE_DIARY_KEY_NAME, key, KEY_OPTIONS);
  return key;
}

async function deleteQuietly(uri: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // Nothing more to do: the next save overwrites it, and it cannot be read without the key.
  }
}

/** Save (replace) the copy for the snapshot's person and site. Never throws. */
export function saveOfflineDiary(snapshot: OfflineDiarySnapshot): Promise<boolean> {
  const queuedAt = generation;
  return enqueue(async () => {
    if (queuedAt !== generation || !supported()) return false;
    try {
      const cipher = getOfflineDiaryCipher();
      const dir = directory();
      const key = await keyForWriting();
      if (!cipher || !dir || !key) return false;
      const sealed = await cipher.encrypt(JSON.stringify(snapshot), key);
      if (queuedAt !== generation) return false;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
      await FileSystem.writeAsStringAsync(`${dir}${offlineDiaryFileName(snapshot.userId, snapshot.siteKey)}`, sealed);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * The saved copy for this person and site, or null: none saved, unreadable, someone else's, or
 * older than 48 hours (deleted as it is found). Never throws.
 */
export function loadOfflineDiary(
  userId: string,
  siteKey: string,
  now: Date = new Date(),
): Promise<OfflineDiarySnapshot | null> {
  return enqueue(async () => {
    if (!supported()) return null;
    const cipher = getOfflineDiaryCipher();
    const dir = directory();
    if (!cipher || !dir) return null;
    const uri = `${dir}${offlineDiaryFileName(userId, siteKey)}`;
    try {
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists) return null;
      const key = await readKey();
      if (!key) {
        await deleteQuietly(uri);
        return null;
      }
      const parsed: unknown = JSON.parse(await cipher.decrypt(await FileSystem.readAsStringAsync(uri), key));
      if (
        !isOfflineDiarySnapshot(parsed) ||
        parsed.userId !== userId ||
        parsed.siteKey !== siteKey ||
        isOfflineDiaryExpired(parsed, now)
      ) {
        await deleteQuietly(uri);
        return null;
      }
      return parsed;
    } catch {
      // Tampered with, written by another key, or half written: not shown, not kept.
      await deleteQuietly(uri);
      return null;
    }
  });
}

/** Delete one site's copies (every person's) after leaving that site. Never throws. */
export function clearOfflineDiaryForSite(siteKey: string): Promise<void> {
  generation += 1;
  return enqueue(async () => {
    const dir = directory();
    if (!dir || Platform.OS === 'web') return;
    try {
      const names = await FileSystem.readDirectoryAsync(dir);
      const suffix = `__${safe(siteKey)}.enc`;
      await Promise.all(names.filter((n) => n.endsWith(suffix)).map((n) => deleteQuietly(`${dir}${n}`)));
    } catch {
      // No folder yet: nothing saved.
    }
  });
}

/** Delete every copy and the key (sign-out, or the session ending). Never throws. */
export function clearAllOfflineDiaries(): Promise<void> {
  generation += 1;
  return enqueue(async () => {
    if (Platform.OS === 'web') return;
    const dir = directory();
    if (dir) await deleteQuietly(dir);
    try {
      await SecureStore.deleteItemAsync(OFFLINE_DIARY_KEY_NAME, KEY_OPTIONS);
    } catch {
      // The files are gone already; a key on its own opens nothing.
    }
  });
}
