/**
 * How the Import step keeps going when a batch does not get through (import review B4): a dropped
 * connection, a busy server or another batch already running is tried again, a little later each
 * time, instead of ending in an error. The import itself carries on either way. Kept identical in
 * the web and the app (`lib/import/batch-retry.ts`).
 */
const WAITS_MS = [1_000, 3_000, 8_000, 20_000, 30_000];

/** The wait before the next batch, after this many in a row did not get through. */
export function batchRetryWaitMs(failures: number): number {
  if (failures <= 0) return 250;
  return WAITS_MS[Math.min(Math.max(failures, 1), WAITS_MS.length) - 1]!;
}

/** Tries in a row before the page says so. */
export const BATCH_NOTICE_AFTER = 2;

export const BATCH_RETRY_NOTICE =
  'The connection to ResNeo keeps dropping, so we are trying again. Nothing is lost, and the import carries on even if you close this page.';

/** Answers a later try cannot change: not approved, signed out, not allowed, or gone. */
export function batchAnswerIsFinal(status: number | null | undefined, code: string | null | undefined): boolean {
  if (code === 'IMPORT_BATCH_IN_PROGRESS') return false;
  return status === 400 || status === 401 || status === 403 || status === 404 || status === 409;
}
