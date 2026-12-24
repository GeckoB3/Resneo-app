import NetInfo from '@react-native-community/netinfo';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { clearAppMode } from '@/lib/mode/app-mode-store';
import { syncLastSideUser } from '@/lib/mode/last-side';
import { clearLatchedRole } from '@/lib/queries/useRole';
import { unregisterDevice } from '@/lib/push/registerDevice';
import { ANALYTICS_EVENTS, identify, resetAnalytics, track } from '@/lib/analytics';
import { setAccessTokenRefresher, setAuthenticationLostHandler } from '@/lib/api/client';
import { claimUserAccount } from '@/lib/auth/claim-account';
import { isAccountEnumerationError, sendBrandedMagicLink } from '@/lib/auth/magic-link';
import { getAuthCallbackRedirectUrl } from '@/lib/auth/redirect';
import { endStoredSession, readStoredSession } from '@/lib/auth/stored-session';
import { setObservabilityUser } from '@/lib/observability';
import { setQueryAuthScope } from '@/lib/queries/keys';
import { markSiteOfferDue, syncChosenSiteUser } from '@/lib/sites/active-site';
import { syncSharedDiaryDateUser } from '@/lib/dates/shared-diary-date';
import { queryClient } from '@/lib/queries/queryClient';
import { clearAllOfflineDiaries } from '@/lib/offline-diary/store';
import { clearAllStocktakeDrafts } from '@/lib/retail/stocktake-draft';
import { clearAllServicesSetups } from '@/lib/services-setup/setup-storage';
import { getSupabase } from '@/lib/supabase';
import {
  signInEmailSchema,
  signInPasswordSchema,
} from '@/lib/validation/auth';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  initError: string | null;
  /**
   * The person is known from the login saved on this phone, but it could not be renewed because the
   * server could not be reached (AP-2). `session` and `user` say who they are; its token may have
   * expired, so nothing is sent with it (`useAccessToken` stays null until the renewal).
   */
  waitingForConnection: boolean;
  /** Try to renew the saved login now. Resolves when the try has finished, whatever came of it. */
  retryConnection: () => Promise<void>;
  /** True when the session was lost unexpectedly (expiry/revocation), not via signOut(). */
  sessionExpired: boolean;
  /** Clear the sessionExpired flag once the notice has been shown. */
  acknowledgeSessionExpiry: () => void;
  /**
   * Send a sign-in email. `codeSent` is true when ResNeo's branded email went
   * out, which is the one carrying a code to type.
   */
  signInWithEmail: (email: string) => Promise<{ error: string | null; codeSent: boolean }>;
  /** Finish signing in with the code from that email. */
  verifySignInCode: (email: string, token: string) => Promise<{ error: string | null }>;
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * How long a launch waits for the login to be renewed before the one saved on the phone stands in.
 * A renewal takes a second or two. With Wi-Fi but no internet it never comes, and waiting for the
 * library to say so took minutes on a phone (23 Dec 2026): it tries for half a minute per caller, one
 * caller at a time, and every `useAccessToken` on screen is a caller ahead of this one.
 */
const STAND_IN_AFTER_MS = 6_000;
/** "Try again" gives its answer within this; the try itself carries on, for the same reason. */
const RETRY_ANSWER_MS = 8_000;
/** How long signing out waits for the server to hear of it before the phone signs out regardless. */
const SIGN_OUT_SERVER_MS = 5_000;

/**
 * Tell the server about a sign-out: stop this device's booking alerts, then revoke the login. Best
 * effort, and only ever with the leaving person's own token, so finishing late cannot touch whoever
 * signs in next.
 */
async function tellServerSignedOut(supabase: SupabaseClient, accessToken: string): Promise<void> {
  try {
    // Alerts FIRST: the DELETE is scoped to auth.uid(), so it is a no-op once the login is revoked.
    // Leaving the row behind sends the next person to sign in on this device the previous venue's
    // booking alerts, client names and all.
    await unregisterDevice(accessToken);
    const { error } = await supabase.auth.admin.signOut(accessToken, 'global');
    if (error) console.warn('[AuthProvider] the server was not told of the sign-out:', error.message);
  } catch (error) {
    console.warn('[AuthProvider] the server was not told of the sign-out:', error);
  }
}

type AuthProviderProps = {
  children: ReactNode;
};

/**
 * Global auth state backed by Supabase + expo-secure-store (via getSupabase()).
 * Listens to onAuthStateChange so magic-link callbacks update the session automatically.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [waitingForConnection, setWaitingForConnection] = useState(false);
  /** The launch check, for `retryConnection` and the moment a connection returns. */
  const checkSessionRef = useRef<() => Promise<void>>(async () => undefined);
  // True only while an explicit signOut() is in flight, so the resulting
  // SIGNED_OUT event isn't mistaken for an unexpected expiry/revocation.
  const isExplicitSignOutRef = useRef(false);
  /*
    Who last signed out here. A renewal already on its way when they did writes their login back to
    the phone when it lands, and that must not sign them in again.
  */
  const signedOutUserIdRef = useRef<string | null>(null);
  /*
    Whether we have already torn down for a dead session. A revoked session
    fails every in-flight query at once, and each failure calls the handler, so
    without this the teardown runs a dozen times over. Reset when a session is
    established, so the NEXT revocation is handled rather than ignored for the
    life of the process.
  */
  const authLossHandledRef = useRef(false);
  /*
    Whether this run has seen the person signed out: null until the first answer.
    A session arriving after `true` is a sign-in the person has just made, as
    against one restored from storage at launch (Supabase reports both as
    SIGNED_IN), and only a sign-in offers the site picker (web roles plan §6.2c).
  */
  const signedOutRef = useRef<boolean | null>(null);

  useEffect(() => {
    let supabase: SupabaseClient;
    try {
      supabase = getSupabase();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Supabase is not configured.';
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot: the client could not be built at start-up
      setInitError(message);
      setIsLoading(false);
      return;
    }

    let active = true;
    /** Supabase has said who is signed in, or that nobody is. Until then the saved login may stand in. */
    let answered = false;
    /** The saved login is standing in now. */
    let waiting = false;

    /** Everything that follows from who is signed in. */
    function applySession(next: Session | null) {
      const userId = next?.user?.id ?? null;
      setSession(next);
      setObservabilityUser(userId);
      setQueryAuthScope(userId);
      // The site chosen on this phone belongs to this login only.
      syncChosenSiteUser(userId);
      // So does the day picked on the Calendar and Appointments tabs: the next sign-in starts on today.
      syncSharedDiaryDateUser(userId);
      // And the side of the app they were last on.
      syncLastSideUser(userId);
      identify(userId);
    }

    /** Take Supabase's answer, in place of the saved login if that was standing in. */
    function answer(next: Session | null) {
      answered = true;
      waiting = false;
      setWaitingForConnection(false);
      applySession(next);
    }

    /**
     * Keep the person signed in from the login saved on this phone while the server cannot be
     * reached (AP-2). False when there is none: then they really are signed out.
     */
    async function standInWithSavedLogin(): Promise<boolean> {
      const saved = await readStoredSession(supabase);
      if (!active || answered) return true;
      if (!saved) return false;
      if (waiting) return true;
      waiting = true;
      applySession(saved);
      signedOutRef.current = false;
      setWaitingForConnection(true);
      setIsLoading(false);
      return true;
    }

    async function checkSession() {
      let found: Session | null = null;
      let failed = false;
      try {
        const { data, error } = await supabase.auth.getSession();
        found = data.session ?? null;
        if (error) {
          failed = true;
          console.warn('[AuthProvider] getSession failed:', error.message);
        }
      } catch (error) {
        failed = true;
        console.warn('[AuthProvider] getSession threw:', error);
      }
      // An event that arrived meanwhile (renewed, signed in, signed out) is the newer answer.
      if (!active || answered) return;
      /*
        A failed renewal is not a sign-out. Supabase deletes the saved login when the server refuses
        it, so one still on the phone only means the server was not reached.
      */
      if (!found && failed && (await standInWithSavedLogin())) return;
      if (!active || answered) return;
      answer(found);
      if (signedOutRef.current === null) signedOutRef.current = !found;
      setIsLoading(false);
    }

    checkSessionRef.current = checkSession;
    void checkSession();
    const standInTimer = setTimeout(() => {
      if (!answered) void standInWithSavedLogin();
    }, STAND_IN_AFTER_MS);

    /*
      No signal: do not sit through the library's own retries (most of a minute) to learn what the
      phone already knows. And when the connection returns, renew at once rather than at the next
      half-minute tick.
    */
    const stopWatchingConnection = NetInfo.addEventListener((state) => {
      if (answered) return;
      if (state.isConnected === false) void standInWithSavedLogin();
      else if (state.isConnected && waiting) void checkSession();
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // "No session" at launch is also what Supabase says when it could not renew one. `checkSession`
      // hears the reason as well, so it alone decides between signed out and no connection.
      if (event === 'INITIAL_SESSION' && !nextSession) return;
      const userId = nextSession?.user?.id ?? null;
      if (userId && userId === signedOutUserIdRef.current) {
        if (event !== 'SIGNED_IN') {
          isExplicitSignOutRef.current = signedOutRef.current === true;
          void endStoredSession(supabase);
          return;
        }
        signedOutUserIdRef.current = null;
      }
      answer(nextSession);

      if (userId) {
        // A live session again: re-arm the dead-session teardown.
        authLossHandledRef.current = false;
        if (event === 'SIGNED_IN') {
          track(ANALYTICS_EVENTS.signInSucceeded);
          if (signedOutRef.current === true) markSiteOfferDue();
        }
        signedOutRef.current = false;
      } else {
        signedOutRef.current = true;
      }
      if (!userId && event === 'SIGNED_OUT') {
        // A SIGNED_OUT we didn't initiate means the refresh token was revoked
        // or expired — flag it so the UI can prompt a friendly re-login.
        if (!isExplicitSignOutRef.current) {
          setSessionExpired(true);
        }
        isExplicitSignOutRef.current = false;
        // However the session ended, the diary saved for it goes too (AP-7).
        void clearAllOfflineDiaries();
      }
      setIsLoading(false);
    });

    // ── Keep the session alive across background → foreground ────────────────
    // React Native freezes JS timers while the app is backgrounded, so
    // Supabase's auto-refresh ticker stops and the in-memory access token can
    // expire. Supabase assumes "always foreground" on native and REQUIRES the
    // host app to drive refresh from the platform's foreground signal (see the
    // startAutoRefresh docs in @supabase/auth-js). Without this, the first
    // calendar/bookings fetch after resuming raced an expired Bearer token →
    // 401 "unauthorised access" until the ticker eventually caught up.
    //
    // startAutoRefresh() runs an immediate refresh tick, so returning to the
    // foreground proactively refreshes a near/already-expired token and emits
    // TOKEN_REFRESHED (updating useAccessToken) before queries refetch. Native
    // only — on web Supabase manages this itself via the Page Visibility API.
    let appStateSub: { remove: () => void } | undefined;
    if (Platform.OS !== 'web') {
      const syncAutoRefresh = (state: AppStateStatus) => {
        if (state === 'active') {
          void supabase.auth.startAutoRefresh();
        } else {
          void supabase.auth.stopAutoRefresh();
        }
      };
      // Align with the current state on mount (cold start is normally active).
      syncAutoRefresh(AppState.currentState);
      appStateSub = AppState.addEventListener('change', syncAutoRefresh);
    }

    // Safety net for the resume race: if a request still goes out with a token
    // that expired while backgrounded, apiFetch asks for a fresh one and retries
    // once. getSession() refreshes an expired token but returns the SAME token
    // when it's still valid — so a "valid session but not venue staff" 401
    // returns null here and is NOT retried (the staff gate still redirects).
    setAccessTokenRefresher(async (expiredToken) => {
      try {
        const {
          data: { session: refreshedSession },
        } = await supabase.auth.getSession();
        const next = refreshedSession?.access_token ?? null;
        return next && next !== expiredToken ? next : null;
      } catch {
        return null;
      }
    });

    /*
      End the session when the server has told us our credentials are dead.

      This is the case Supabase cannot see. A session revoked server-side, by
      signing out everywhere or by requesting account deletion, leaves a JWT in
      storage that is not yet EXPIRED. `getSession()` keeps returning it, no
      refresh is ever attempted, and no SIGNED_OUT is ever emitted. The app
      stays "signed in" holding a token every route rejects, so the root router
      mounts the customer stack and every screen shows its own error. That is
      what "Could not load your account, check your connection" was: not a
      connection problem at all.

      `scope: 'local'` because the server has already done its half. Asking it
      to revoke a session it has revoked is one more 401, and on a dead session
      that call is what would fail and leave the teardown half-done.
    */
    setAuthenticationLostHandler(() => {
      // Many queries fail together on a dead session. One teardown, not twelve.
      if (!active || authLossHandledRef.current) return;
      authLossHandledRef.current = true;

      // NOT flagged as explicit, so the SIGNED_OUT below surfaces the friendly
      // "your session ended, please sign in again" notice rather than passing
      // as something the person asked for. They did not ask for this.
      void getSupabase()
        .auth.signOut({ scope: 'local' })
        .catch(() => {
          // Even a failed local sign-out must not strand them: the state
          // listener is what routes to the login screen.
          setSession(null);
          setSessionExpired(true);
        })
        .finally(() => {
          resetAnalytics();
          clearAppMode();
          clearLatchedRole();
          // The saved offline diary goes with the session (AP-7).
          void clearAllOfflineDiaries();
        });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
      clearTimeout(standInTimer);
      stopWatchingConnection();
      appStateSub?.remove();
      setAccessTokenRefresher(null);
      setAuthenticationLostHandler(null);
    };
  }, []);

  /**
   * Send a sign-in email.
   *
   * ResNeo's own branded email first, because it carries a numeric code the
   * app can verify directly. Supabase's default email only offers a link, and
   * that link has to survive a redirect into a custom scheme, which depends on
   * an allowlist entry and on the mail client and browser cooperating. When it
   * does not, it fails silently by landing on the website.
   *
   * `codeSent` tells the caller which email is arriving, and therefore whether
   * to offer the code box. Offering it for an email with no code in it would be
   * asking for something that does not exist.
   */
  const signInWithEmail = useCallback(async (email: string) => {
    try {
      const supabase = getSupabase();
      const parsed = signInEmailSchema.safeParse({ email });
      if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message ?? 'Enter a valid email.', codeSent: false };
      }

      const branded = await sendBrandedMagicLink(parsed.data.email);
      if (branded.status === 'sent') {
        return { error: null, codeSent: true };
      }
      if (branded.status === 'error') {
        // A rate limit, which is a real answer. Falling through to Supabase
        // would send the mail the server just declined to send.
        return { error: branded.message, codeSent: false };
      }

      // Fallback: the server could not send its own email. Supabase's is a
      // worse experience, not a worse outcome, and it is better than no way in.
      const { error } = await supabase.auth.signInWithOtp({
        email: parsed.data.email,
        options: {
          // Opens this app via resneo://callback when the user taps the email link.
          emailRedirectTo: getAuthCallbackRedirectUrl(),
          /*
            NEVER create an account from this screen.

            supabase-js defaults `shouldCreateUser` to true, so a mistyped
            address silently produced a NEW empty account and a working sign-in
            link for it. Somebody trying to get back into the account they
            already have would be signed in to a stranger's-eye view of nothing
            and conclude their bookings had been lost.

            It is also what the branded route already does: `generateLink`
            refuses an address it does not know, and this fallback was quietly
            undoing that refusal. In ResNeo an account comes from making a
            booking or being invited to a venue, never from typing an address
            into this box.
          */
          shouldCreateUser: false,
        },
      });

      if (error) {
        /*
          An unknown address must not be reported as unknown.

          Now that this screen never creates an account, Supabase refuses an
          address it does not recognise, and passing that refusal on would turn
          sign-in into an account checker: type an address, learn whether that
          person has a ResNeo account. So it is answered exactly as a successful
          send is, which is the same stance `send-magic-link` takes when it
          returns `{ fallback: true }` for a user that does not exist.

          The screen carries a line about what to do when nothing arrives, so
          somebody who simply mistyped is not left guessing. That is the honest
          way to keep this quiet: say nothing about the address, and say plainly
          what to do next.
        */
        if (isAccountEnumerationError(error)) {
          return { error: null, codeSent: false };
        }
        return { error: error.message, codeSent: false };
      }

      return { error: null, codeSent: false };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not send magic link.';
      return { error: message, codeSent: false };
    }
  }, []);

  /**
   * Finish signing in with the code from the branded email.
   *
   * This is the whole point of the branded route. `verifyOtp` talks straight to
   * Supabase and returns a session, so nothing here depends on a redirect, a
   * custom scheme, an allowlist entry, or a mail client being willing to hand
   * one off. `type: 'email'` is the magic-link OTP, which is what
   * `generateLink` put in the message.
   */
  const verifySignInCode = useCallback(async (email: string, token: string) => {
    try {
      const supabase = getSupabase();
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: token.trim(),
        type: 'email',
      });
      if (error) {
        return { error: error.message };
      }
      await claimUserAccount(supabase, 'AuthProvider');
      // The onAuthStateChange listener above picks the session up and the root
      // router moves; there is nothing to navigate to from here.
      return { error: null };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : 'Could not verify that code.',
      };
    }
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    try {
      const supabase = getSupabase();
      const parsed = signInPasswordSchema.safeParse({ email, password });
      if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message ?? 'Check your email and password.' };
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (error) {
        return { error: error.message };
      }

      // Matches the web resolve-next flow; staff are normally already linked by id.
      await claimUserAccount(supabase, 'AuthProvider');

      return { error: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not sign in.';
      return { error: message };
    }
  }, []);

  /*
    THERE IS NO `requestPasswordReset` ANY MORE, deliberately.

    It called `supabase.auth.resetPasswordForEmail` with a `resneo://callback`
    redirect, which is the last thing in this app that depended on a mail client
    and a browser being willing to hand a custom scheme off from an HTTP 302.
    That is the failure that made magic-link sign-in unreachable, and it fails
    the same silent way here: the recovery link lands on the website and the
    person never gets back in.

    Forgetting a password no longer needs its own email. The branded sign-in
    code signs somebody in without one, and both sides of the app can then set a
    password while signed in: staff on `manage/account`, customers on their
    profile. The reset email was a second way to reach a screen that is already
    reachable, over the one transport that does not work.

    The email it sent was also Supabase's own, from
    noreply@mail.app.supabase.io, because `resetPasswordForEmail` is sent BY
    Supabase and no code here could change the sender. The branded route is the
    only path this app has to a ResNeo-templated email.

    `app/(auth)/callback.tsx` still HONOURS a `recovery` link. Not generating
    them is different from refusing one, and a link already in somebody's inbox,
    or one sent by the web, should still work. The same branch carries `invite`,
    which is how staff are onboarded, so it is load-bearing regardless.
  */

  const acknowledgeSessionExpiry = useCallback(() => setSessionExpired(false), []);

  const retryConnection = useCallback(async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      checkSessionRef.current(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, RETRY_ANSWER_MS);
      }),
    ]);
    if (timer) clearTimeout(timer);
  }, []);

  const signOut = useCallback(async () => {
    // Mark this as a deliberate sign-out so the SIGNED_OUT event above isn't
    // surfaced as a "session expired" notice.
    isExplicitSignOutRef.current = true;
    track(ANALYTICS_EVENTS.signedOut);
    const supabase = getSupabase();
    // Read from the phone, not `getSession()`, which first tries to renew an expired login and with
    // no signal takes most of a minute to give up.
    const leaving = await readStoredSession(supabase);
    if (leaving) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        tellServerSignedOut(supabase, leaving.access_token),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, SIGN_OUT_SERVER_MS);
        }),
      ]);
      if (timer) clearTimeout(timer);
    }
    // Signed out on this phone whatever the network did.
    signedOutUserIdRef.current = leaving?.user.id ?? null;
    await endStoredSession(supabase);
    resetAnalytics();
    /*
      Forget which side of the app the departing person chose. The next user of
      a device is very often somebody else, and on a shared salon tablet an
      inherited choice would drop a staff member into customer mode with no
      explanation of why their calendar had vanished.
    */
    clearAppMode();
    clearLatchedRole();
    // A services setup left half-checked belongs to the person leaving (web: sign-out's
    // Clear-Site-Data takes the browser's copy with it).
    void clearAllServicesSetups();
    // So are stocktake counts still waiting to send (POS app step 4).
    void clearAllStocktakeDrafts();
    // And the saved offline diary, every site's, with its key (AP-7).
    void clearAllOfflineDiaries();
    // Drop all cached venue data so a subsequent user can never transiently see
    // the previous user's bookings/clients before their own queries load.
    queryClient.clear();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isLoading,
      initError,
      waitingForConnection,
      retryConnection,
      sessionExpired,
      acknowledgeSessionExpiry,
      signInWithEmail,
      verifySignInCode,
      signInWithPassword,
      signOut,
    }),
    [
      session,
      isLoading,
      initError,
      waitingForConnection,
      retryConnection,
      sessionExpired,
      acknowledgeSessionExpiry,
      signInWithEmail,
      verifySignInCode,
      signInWithPassword,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Read auth state anywhere under AppProviders. */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return context;
}
