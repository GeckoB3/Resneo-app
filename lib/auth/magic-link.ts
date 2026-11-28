import { ApiError, apiFetch, isApiErrorBody } from '@/lib/api/client';

/**
 * Ask ResNeo to send its own branded sign-in email.
 *
 * **Why this exists rather than `supabase.auth.signInWithOtp`.** Calling
 * Supabase directly sends Supabase's default template, from
 * `noreply@mail.app.supabase.io`, whose link points at GoTrue's verify endpoint
 * and comes back to a `resneo://` redirect. That redirect is the fragile part:
 * it depends on the custom scheme being on the project's allowlist, and on the
 * mail client and browser being willing to hand a custom scheme off from an
 * HTTP 302. Plenty are not, and when it fails it fails silently, landing on the
 * website instead of the app with nothing logged anywhere.
 *
 * `POST /api/auth/send-magic-link` is the route the web signs in through. It is
 * public, it sends from `bookings@resneo.com`, and it puts a numeric code in
 * the email for exactly this caller: the route's own comment says a native
 * client "CAN call `verifyOtp` directly against Supabase with this code, which
 * means the app needs no ResNeo route to sign in at all". The email says
 * "Using the ResNeo app? Enter this code instead". The app simply never asked.
 *
 * Typing the code removes the whole class of failure above. There is no
 * redirect, no custom scheme, no allowlist and no email client in the path.
 */
export type MagicLinkOutcome =
  /** The branded email is on its way and carries a code to type. */
  | { status: 'sent' }
  /**
   * The server declined to send it and asked us to use Supabase instead. Not an
   * error: the route answers this when SendGrid is unconfigured or link
   * generation failed, precisely so the caller still has a way in.
   */
  | { status: 'fallback' }
  | { status: 'error'; message: string };

/**
 * Send the branded email.
 *
 * Unauthenticated by design: this is how somebody with no session gets one.
 */
export async function sendBrandedMagicLink(email: string): Promise<MagicLinkOutcome> {
  try {
    const body = await apiFetch<{ ok?: boolean; fallback?: boolean }>(
      '/api/auth/send-magic-link',
      // `client: 'app'` makes the emailed button open the app (the link carries
      // resneo://callback) instead of signing the customer into the website and
      // spending the one token the code in the same email needs.
      { method: 'POST', body: JSON.stringify({ email, client: 'app' }) },
    );
    // `{ fallback: true }` is a 200. Treating it as success would show "check
    // your email" for a message that was never sent.
    return body?.fallback ? { status: 'fallback' } : { status: 'sent' };
  } catch (err) {
    /*
      A 429 is the one refusal worth repeating word for word. The route rate
      limits per address as well as per IP, specifically to protect somebody
      whose inbox is being bombed, and "try again shortly" is information the
      person needs rather than a failure to hide.
    */
    if (err instanceof ApiError && err.status === 429) {
      const detail = isApiErrorBody(err.body) ? err.body.error : null;
      return { status: 'error', message: detail ?? 'Too many attempts. Try again shortly.' };
    }
    /*
      Anything else falls back rather than failing. A customer trying to sign in
      does not care which of two mail systems carries the message, and refusing
      to sign them in because OUR nicer email failed would be choosing branding
      over access.
    */
    return { status: 'fallback' };
  }
}

/*
  THE APP MUST NOT ASSUME THE LENGTH OF THE CODE.

  Supabase's email OTP length is a per-project setting. `supabase/config.toml`
  in the web repo says `otp_length = 6`, but that file configures a LOCAL
  `supabase start` and has no bearing on a hosted project, which carries its own
  dashboard value. Both hosted projects were set to six on 28 Nov 2026, but
  staging sent eight before that, and either can be changed again from its
  dashboard without any app release.

  This mattered rather than being a detail: capping the input at six truncated
  an eight-digit code AS IT WAS TYPED, so the field silently refused to hold the
  code the email had just given somebody, and nothing they did could get it in.

  So the app takes any plausible run of digits and lets Supabase judge it. Six
  is the floor Supabase allows, used only to decide when the button stops being
  disabled; the ceiling is generous for the same reason the floor is low.
*/
const MIN_CODE_DIGITS = 6;
const MAX_CODE_DIGITS = 12;
/** A run of digits long enough to be a whole code. */
const CODE_RUN = /\d{6,}/;

/** Whether a typed code is worth sending to Supabase to be judged. */
export function isLikelySignInCode(value: string): boolean {
  return normaliseSignInCode(value).length >= MIN_CODE_DIGITS;
}

/**
 * The code in whatever was typed or pasted. A run of at least six digits is
 * taken as the code, so a paste of a whole sentence or of the email ("lasts 24
 * hours ... 12345678") keeps the code and not the other numbers around it.
 * With no such run, every digit is kept, so "123 456" and digit-by-digit typing
 * still work.
 */
export function normaliseSignInCode(value: string): string {
  const run = value.match(CODE_RUN);
  const digits = run ? run[0] : value.replace(/\D/g, '');
  return digits.slice(0, MAX_CODE_DIGITS);
}

/*
  NO NATIVE maxLength ON THE CODE FIELD.

  `normaliseSignInCode` already caps the code at MAX_CODE_DIGITS digits. A
  native `maxLength` on the TextInput cut a paste to its first characters
  BEFORE the digits were pulled out, so pasting a line out of the email such as
  "Or enter this code in the app: 12345678" left "Or enter thi" and an empty
  box (reported 28 Nov 2026). Let the whole paste arrive and keep the digits.
*/

/**
 * The digits in whatever was on the clipboard, or null when there are too few
 * to be a code, so the paste button can say so instead of filling the box with
 * a stray number.
 */
export function signInCodeFromClipboard(value: string | null | undefined): string | null {
  const code = normaliseSignInCode(value ?? '');
  return code.length >= MIN_CODE_DIGITS ? code : null;
}

/**
 * Whether a sign-in failure would tell the caller that an address has no
 * account.
 *
 * Since the app stopped creating accounts from the sign-in box, an unknown
 * address makes Supabase refuse rather than sign anybody up. Showing that
 * refusal turns this screen into an account checker: type an address, learn
 * whether that person has a ResNeo account. The web deliberately avoids exactly
 * this, which is why `send-magic-link` returns the same `{ fallback: true }`
 * whether link generation failed or the user simply does not exist.
 *
 * MATCHED BROADLY ON PURPOSE. The precise code comes from GoTrue on the server,
 * not from anything enumerable in `@supabase/auth-js`, so it could not be
 * verified from this repo and a single guessed string would fail open, leaking
 * the thing it was written to protect. Several spellings and a status are
 * checked instead: over-matching costs a person a slightly vaguer message,
 * under-matching costs everyone the guarantee.
 */
export function isAccountEnumerationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, status, message } = error as {
    code?: unknown;
    status?: unknown;
    message?: unknown;
  };

  if (typeof code === 'string') {
    if (['otp_disabled', 'signup_disabled', 'user_not_found', 'email_not_confirmed'].includes(code))
      return true;
  }
  if (typeof message === 'string') {
    if (/signups?\s+not\s+allowed|user\s+not\s+found|no\s+account/i.test(message)) return true;
  }
  // 422 is what GoTrue answers when it will not create the user it was asked
  // about. On this call there is no other reason to see one.
  return status === 422;
}
