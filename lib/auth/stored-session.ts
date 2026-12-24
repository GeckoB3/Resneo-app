import type { Session, SupabaseClient } from '@supabase/supabase-js';

/**
 * The login saved on this phone, read without asking the server anything (AP-2, 23 Dec 2026).
 *
 * `supabase.auth.getSession()` renews an expired login first. With no signal the renewal fails after
 * most of a minute and it answers "no session" plus an error, although the login is still in
 * storage and will renew itself later. Taken at its word, that put someone opening the app on a
 * morning with no signal on the sign-in screen, and hid the diary saved for exactly that moment.
 * Supabase deletes the saved login itself when the server really refuses it, so one that is still
 * here is one that has only not been renewed yet.
 *
 * The access token inside may have expired. It says WHO is signed in; it is never to be sent.
 *
 * Read through the client's own storage and key, so the two can never disagree about where it is.
 */
export async function readStoredSession(client: SupabaseClient): Promise<Session | null> {
  const { storage, storageKey } = client.auth as unknown as {
    storage?: { getItem: (key: string) => Promise<string | null> | string | null };
    storageKey?: string;
  };
  if (!storage || !storageKey) return null;
  try {
    const raw = await storage.getItem(storageKey);
    const parsed = raw ? (JSON.parse(raw) as Partial<Session> | null) : null;
    return parsed?.access_token && parsed.refresh_token && typeof parsed.user?.id === 'string'
      ? (parsed as Session)
      : null;
  } catch {
    return null;
  }
}

/**
 * End the session on this phone, asking the server nothing (24 Dec 2026).
 *
 * `supabase.auth.signOut()` tells the server first, whatever its scope, and when the server cannot be
 * reached it returns the network error and keeps the login. Someone signing out of a shared phone
 * with no signal was left signed in. It also waits its turn behind a renewal in progress, and one
 * given up on would still run later, on whoever had signed in by then.
 *
 * This is the library's own last step of a sign-out: delete the saved login and tell every listener
 * SIGNED_OUT. It is private there, so `AuthProvider.no-signal.test.tsx` runs it on the real library.
 */
export async function endStoredSession(client: SupabaseClient): Promise<void> {
  const auth = client.auth as unknown as {
    _removeSession?: () => Promise<void>;
    storage?: { removeItem: (key: string) => Promise<void> | void };
    storageKey?: string;
  };
  if (typeof auth._removeSession === 'function') {
    await auth._removeSession();
    return;
  }
  // With no saved login there is nothing to tell the server, so the library's own sign-out completes.
  if (auth.storage && auth.storageKey) await auth.storage.removeItem(auth.storageKey);
  await client.auth.signOut({ scope: 'local' });
}
