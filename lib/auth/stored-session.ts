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
