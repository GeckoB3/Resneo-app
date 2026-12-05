/**
 * The production soft contract check (codebase health plan 2.5, step 8 of 2.6).
 *
 * In development and tests `apiFetch` checks every answer against the web's response schemas and
 * warns in the console (`warnOnResponseMismatch`). A store build skips that, so a web release that
 * changes a field the app reads would go unseen until a screen broke. This module closes that gap
 * for the few routes where a wrong shape costs most: the booking reads the diary and booking screen
 * are built from, the quote, and the writes that move money.
 *
 * The rules, each covered by `client.response-check.test.ts`:
 * - It runs after the answer is read, in `setTimeout(0)` and inside try/catch: it never throws,
 *   never delays the answer, and never changes it (zod's `safeParse` does not touch its input).
 * - It covers only the allow-list below.
 * - It reports at most once per `METHOD route ok|error` in a session, and at most 10 times in all.
 * - A report carries the zod issue paths and messages only, NEVER the values: an answer holds
 *   client names, phone numbers and notes. Record keys that are not plain field names (ids, dates,
 *   anything else) are written as `:key`.
 * - `EXPO_PUBLIC_CONTRACT_REPORTS=off` turns it off.
 */
import { findResponseContract } from '@/lib/api/response-schemas';
import { captureMessage } from '@/lib/observability';
import { routePathWithoutIds } from '@/lib/observability/api-failure-reporting';

/**
 * The routes checked, as `METHOD` and the route's path pattern in `lib/api/response-schemas.ts`.
 * Each must have a schema there (a test holds this to it).
 *
 * Asked for but with no schema yet, so not checked (add one on the web, copy it, then list it):
 * - GET  /api/venue/calendar-grid
 * - POST /api/venue/bookings/card-requests, POST /api/venue/bookings/confirm-without-card
 * - POS: POST /api/venue/pos/sales, PATCH /api/venue/pos/sales/[id], POST /api/venue/pos/sales/[id]/
 *   (payments, complete, void, refund, tips, discounts, loyalty-reward, pay-links), the sale
 *   payment's cancel, reader and card-consent, pay-link send and cancel, and
 *   /api/venue/pos/payments/[id]/(collect, claim, cancel)
 * - Cards: /api/venue/pos/guests/[id]/cards, /api/venue/guests/[id]/card-on-file,
 *   /api/v1/me/payment-methods/card-on-file (and /confirm)
 * - Balances: /api/venue/guests/[id]/stored-value, /api/venue/guests/[id]/loyalty-card/adjust
 */
export const CONTRACT_REPORT_ROUTES: readonly string[] = [
  'GET /api/venue/bookings/[id]',
  'GET /api/venue/bookings/list',
  'POST /api/venue/bookings/quote',
  'POST /api/venue/bookings/[id]/deposit',
  'POST /api/venue/bookings/[id]/charge',
  'POST /api/venue/visits/[groupBookingId]/charge-no-show',
  'DELETE /api/account/payment-methods/[venueId]/[paymentMethodId]',
];

const ALLOWED = new Set(CONTRACT_REPORT_ROUTES);

/** Reports in one session, at most. */
export const MAX_CONTRACT_REPORTS = 10;
/** Issues listed in one report, at most. */
const MAX_ISSUES = 10;
/** A field name, safe to send. Anything else in a path (an id, a date, a name) is a value. */
const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

type IssueLike = { code?: unknown; path?: readonly unknown[]; message?: unknown };

const reportedKeys = new Set<string>();
let reportsSent = 0;

/** Off only when `EXPO_PUBLIC_CONTRACT_REPORTS=off`. Read per call, so a test can switch it. */
export function contractReportsEnabled(): boolean {
  return process.env.EXPO_PUBLIC_CONTRACT_REPORTS !== 'off';
}

function issuePath(path: readonly unknown[] | undefined): string {
  if (!path || path.length === 0) return '(body)';
  return path
    .map((part) => (typeof part === 'number' ? String(part) : typeof part === 'string' && FIELD_NAME.test(part) ? part : ':key'))
    .join('.');
}

function issueMessage(issue: IssueLike): string {
  // The one zod message that names what the answer held (its unexpected keys).
  if (issue.code === 'unrecognized_keys') return 'Unrecognized keys';
  return typeof issue.message === 'string' ? issue.message.slice(0, 160) : 'Invalid';
}

/** `path.to.field: message` for each issue (at most ten), with no value from the answer in it. */
export function describeContractIssues(issues: readonly IssueLike[]): string[] {
  return issues.slice(0, MAX_ISSUES).map((issue) => `${issuePath(issue.path)}: ${issueMessage(issue)}`);
}

/** Check one answer now and report a mismatch. Never throws. */
export function checkContractNow(method: string, path: string, status: number, body: unknown): void {
  try {
    if (!contractReportsEnabled() || reportsSent >= MAX_CONTRACT_REPORTS) return;
    const verb = method.toUpperCase();
    const contract = findResponseContract(verb, path);
    if (!contract || !ALLOWED.has(`${contract.method} ${contract.path}`)) return;
    const route = routePathWithoutIds(path);
    const outcome = status >= 400 ? 'error' : 'ok';
    const key = `${verb} ${route} ${outcome}`;
    if (reportedKeys.has(key)) return;

    const parsed = (status >= 400 ? contract.error : contract.success).safeParse(body);
    if (parsed.success) return;

    reportedKeys.add(key);
    reportsSent++;
    const issues = parsed.error.issues as readonly IssueLike[];
    captureMessage(
      `[api-contract] ${verb} ${route} ${status}`,
      'warning',
      {
        method: verb,
        route,
        status,
        contract: contract.path,
        issue_count: issues.length,
        issues: describeContractIssues(issues).join('\n'),
      },
      { tags: { route }, fingerprint: ['api-contract', verb, route] },
    );
  } catch {
    // A fault in the check (a schema that throws, a reporter that throws) must never reach a screen.
  }
}

/** Check one answer after the caller has it (`setTimeout(0)`). Never throws, never blocks. */
export function scheduleContractCheck(method: string, path: string, status: number, body: unknown): void {
  try {
    if (!contractReportsEnabled() || reportsSent >= MAX_CONTRACT_REPORTS) return;
    setTimeout(() => checkContractNow(method, path, status, body), 0);
  } catch {
    // Never let the check fail a request.
  }
}

/** Forget what was reported (tests only). */
export function resetContractReportsForTests(): void {
  reportedKeys.clear();
  reportsSent = 0;
}
