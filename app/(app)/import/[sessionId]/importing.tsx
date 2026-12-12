import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { FinishedNextSteps } from '@/components/import/FinishedNextSteps';
import { ImportBanner, ProgressBar, importStyles } from '@/components/import/ImportParts';
import { ImportStepFrame } from '@/components/import/ImportStepFrame';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { importErrorCode, importErrorMessage, useImportApi } from '@/lib/import/api';
import { BATCH_NOTICE_AFTER, BATCH_RETRY_NOTICE, batchAnswerIsFinal, batchRetryWaitMs } from '@/lib/import/batch-retry';
import { elapsedLabel, etaLabel, notStartedStep, POLL_FAILURE_THRESHOLD } from '@/lib/import/progress';
import { IMPORT_HUB_ROUTE, importReportRoute, importStepRoute } from '@/lib/import/session-status';
import type { ImportProgress, QaReport } from '@/lib/import/types';
import { shareTextFile } from '@/lib/share/share-text-file';
import { useToast } from '@/providers/ToastProvider';
import { useVenueContext } from '@/providers/VenueProvider';

/**
 * Step 6, Import (web `ImportingStepClient`). Carries on an import that "Approve and start
 * import" began: it posts one batch at a time while a once-a-second check moves the bar, then
 * shows what came in, a spot check, the report and a way to the clients list. It never starts
 * an import; opened on one that was not approved, it says so and points back.
 */
export default function ImportingStepScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  return (
    <ImportStepFrame title="Import" sessionId={sessionId} step="importing">
      <ImportingStep sessionId={String(sessionId)} />
    </ImportStepFrame>
  );
}

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function ImportingStep({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const toast = useToast();
  const api = useImportApi();
  const { terminology } = useVenueContext();
  const clientLabel = terminology.client;
  const startMs = useRef<number | null>(null);
  /** When the run started (the server's `started_at`, or our first batch), for the clock. */
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [executing, setExecuting] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [notStarted, setNotStarted] = useState(false);
  const [pollFailures, setPollFailures] = useState(0);
  const [pollError, setPollError] = useState<string | null>(null);
  const [qa, setQa] = useState<QaReport | null>(null);
  const [sharing, setSharing] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  /** The last tries at a batch did not get through, and another is coming. */
  const [retryNotice, setRetryNotice] = useState(false);

  /** Try again on an import that stopped part way: carries on from its saved place (web review U15). */
  async function tryAgain() {
    setRetrying(true);
    setRetryError(null);
    try {
      await api.retryImport(sessionId);
      setError(null);
      setRunKey((k) => k + 1);
    } catch (e) {
      setRetryError(importErrorMessage(e, 'The import did not start again. Please try again.'));
    } finally {
      setRetrying(false);
    }
  }
  const qaRequested = useRef(false);

  // The clock ticks while the import runs, for the elapsed time and time left.
  useEffect(() => {
    if (progress?.status !== 'importing' && !executing) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [progress?.status, executing]);

  // The spot check runs once the import completes (advisory).
  useEffect(() => {
    if (progress?.status !== 'complete' || qaRequested.current) return;
    qaRequested.current = true;
    void api
      .qa(sessionId)
      .then((j) => {
        if (j.report) setQa(j.report);
      })
      .catch(() => {});
  }, [progress?.status, api, sessionId]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const stopPolling = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };

    const pollOnce = async (): Promise<ImportProgress> => {
      const data = await api.progress(sessionId);
      if (cancelled) return data;
      setPollFailures(0);
      setPollError(null);
      if (startMs.current === null && data.status === 'importing' && data.started_at) {
        const t = Date.parse(data.started_at);
        if (!Number.isNaN(t)) {
          startMs.current = t;
          setStartedAt(t);
        }
      }
      setProgress(data);
      if (data.status === 'complete' || data.status === 'failed' || data.status === 'undone') stopPolling();
      return data;
    };

    void (async () => {
      setError(null);
      setRetryNotice(false);
      setNotStarted(false);
      try {
        timer = setInterval(() => {
          void pollOnce().catch((e: unknown) => {
            if (cancelled) return;
            setPollFailures((n) => {
              const next = n + 1;
              if (next >= POLL_FAILURE_THRESHOLD) {
                setPollError(importErrorMessage(e, 'The progress could not be loaded. Check you are still signed in.'));
              }
              return next;
            });
          });
        }, 1000);

        const first = await pollOnce();
        if (cancelled || first.status === 'complete' || first.status === 'failed') return;
        if (first.status !== 'importing') {
          stopPolling();
          setNotStarted(true);
          return;
        }

        let failures = 0;
        while (!cancelled) {
          if (startMs.current === null) {
            startMs.current = Date.now();
            setStartedAt(startMs.current);
          }
          let through = false;
          setExecuting(true);
          try {
            const body = await api.executeBatch(sessionId);
            through = body.stalled !== true;
          } catch (e) {
            const code = importErrorCode(e);
            if (code === 'IMPORT_NOT_APPROVED' || code === 'IMPORT_NOT_READY') {
              stopPolling();
              if (!cancelled) setNotStarted(true);
              return;
            }
            // Anything else a later try may get past: the connection dropped, or the server was busy.
            if (batchAnswerIsFinal(e instanceof ApiError ? e.status : null, code)) throw e;
          } finally {
            if (!cancelled) setExecuting(false);
          }
          // Where the import is now, whatever this batch answered: it may have finished or stopped.
          const at = await pollOnce().catch(() => null);
          if (cancelled || (at && at.status !== 'importing')) return;

          failures = through ? 0 : failures + 1;
          setRetryNotice(failures >= BATCH_NOTICE_AFTER);
          await new Promise((r) => setTimeout(r, batchRetryWaitMs(failures)));
        }
      } catch (e) {
        if (!cancelled) {
          setError(
            importErrorMessage(
              e,
              'The import request did not finish. The server may still be working: wait a minute, then check again.',
            ),
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [api, sessionId, runKey]);

  async function shareReport() {
    setSharing(true);
    try {
      const csv = await api.reportCsv(sessionId);
      const res = await shareTextFile({
        filename: `import-report-${sessionId.slice(0, 8)}.csv`,
        body: csv,
        mimeType: 'text/csv',
        uti: 'public.comma-separated-values-text',
        dialogTitle: 'Import report',
      });
      if (!res.ok && res.reason !== 'web-download') toast.error('The report could not be shared. Please try again.');
    } catch (e) {
      toast.error(importErrorMessage(e, 'The report could not be loaded. Please try again.'));
    }
    setSharing(false);
  }

  const pct = progress?.percent ?? 0;
  const elapsed = now ? elapsedLabel(progress, startedAt, now) : null;
  const eta = now ? etaLabel(progress, startedAt, now) : null;
  const stage = (() => {
    if (error) return null;
    if (pollError) return 'Could not refresh the progress';
    if (progress?.status === 'complete') return 'Finished';
    if (progress?.status === 'failed') return 'Stopped';
    if (executing) return 'Importing…';
    if (progress?.status === 'importing') return 'Import in progress…';
    if (!progress) return 'Loading the import…';
    return null;
  })();
  const back = notStartedStep(progress?.status);

  return (
    <View style={importStyles.stack}>
      <View style={importStyles.tight}>
        <Text variant="heading">{progress?.status === 'complete' ? 'Import finished' : 'Importing'}</Text>
        {progress?.status !== 'complete' ? (
          <Text variant="bodySmall" tone="secondary">
            Progress is saved as it goes. You can leave this screen: the import carries on, and we email you when it finishes.
          </Text>
        ) : null}
      </View>

      {error ? (
        <ImportBanner tone="danger" action={{ label: 'Check again', onPress: () => setRunKey((k) => k + 1) }}>
          {error}
        </ImportBanner>
      ) : null}

      {retryNotice && !error && progress?.status === 'importing' ? (
        <ImportBanner tone="warning">{BATCH_RETRY_NOTICE}</ImportBanner>
      ) : null}

      {pollError && !error ? (
        <ImportBanner
          tone="warning"
          title="Progress updates have paused."
          action={{ label: 'Check again', onPress: () => setRunKey((k) => k + 1) }}>
          {`${pollError}${pollFailures > 0 ? ` (${pollFailures} failed checks)` : ''}`}
        </ImportBanner>
      ) : null}

      {notStarted && !error ? (
        <Card padded>
          {progress?.status === 'undone' ? (
            <View style={importStyles.stack}>
              <Text variant="subheading">This import was undone</Text>
              <Text variant="bodySmall" tone="secondary">
                What it added has been taken out again. Start a new import if you want to bring the file in again.
              </Text>
              <Button label="Back to imports" variant="secondary" onPress={() => router.replace(IMPORT_HUB_ROUTE)} />
            </View>
          ) : (
            <View style={importStyles.stack}>
              <Text variant="subheading">This import has not started yet</Text>
              <Text variant="bodySmall" tone="secondary">
                Nothing has been added to your business. An import only starts when you press Review and approve on Check
                your files, then Approve and start import.
              </Text>
              <Button label={back.label} onPress={() => router.replace(importStepRoute(sessionId, back.step))} />
            </View>
          )}
        </Card>
      ) : null}

      {!error && !notStarted ? (
        <Card padded>
          <View style={importStyles.stack}>
            <View style={importStyles.between}>
              <Text variant="label">Progress</Text>
              {stage ? (
                <Text variant="caption" tone="brand" accessibilityLiveRegion="polite">
                  {stage}
                </Text>
              ) : null}
            </View>
            <ProgressBar percent={pct} label="Import progress" />
            <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
              {`${progress?.progress_processed ?? 0} of ${progress?.progress_total ?? 0} rows, ${pct}%${elapsed ? `. Elapsed ${elapsed}` : ''}${eta ? `. ${eta} left` : ''}`}
            </Text>
            {progress?.status === 'importing' && executing && (progress.progress_processed ?? 0) === 0 && (progress.progress_total ?? 0) > 0 ? (
              <Text variant="caption" tone="muted">
                The row count moves after each batch on the server, often within the first minute on a large file.
              </Text>
            ) : null}

            {progress?.status === 'complete' ? (
              <View style={importStyles.stack}>
                <Text variant="subheading" tone="success" accessibilityRole="header">
                  Your import is finished
                </Text>
                <Text variant="bodySmall">
                  {`${capitalize(clientLabel)}s brought in: ${(progress.imported_clients ?? 0).toLocaleString('en-GB')}${
                    progress.updated_existing ? ` (${progress.updated_existing.toLocaleString('en-GB')} already in ResNeo, now updated)` : ''
                  }`}
                </Text>
                <Text variant="bodySmall">{`Appointments brought in: ${(progress.imported_bookings ?? 0).toLocaleString('en-GB')}`}</Text>
                <Text variant="bodySmall">{`Rows left out: ${(progress.skipped_rows ?? 0).toLocaleString('en-GB')}`}</Text>
                {(progress.repeated_rows_skipped ?? 0) > 0 ? (
                  <Text variant="caption" tone="secondary">
                    {progress.repeated_rows_skipped === 1
                      ? '1 of the rows left out was an exact repeat of an earlier row in your file, so that appointment was not brought in twice.'
                      : `${progress.repeated_rows_skipped} of the rows left out were exact repeats of earlier rows in your file, so those appointments were not brought in twice.`}
                  </Text>
                ) : null}
                {(progress.overlapping_appointments ?? 0) > 0 ? (
                  <ImportBanner tone="warning">
                    {`${progress.overlapping_appointments === 1 ? '1 upcoming appointment overlaps' : `${progress.overlapping_appointments} upcoming appointments overlap`} another on the same calendar. They were imported as your file had them. The import report lists each one, so you can move them in your calendar.`}
                  </ImportBanner>
                ) : null}
                {qa && qa.checked > 0 ? (
                  <ImportBanner tone={qa.mismatches.length === 0 ? 'success' : 'warning'}>{qa.summary}</ImportBanner>
                ) : null}
                <FinishedNextSteps sessionId={sessionId} undoUntil={progress.undo_available_until ?? null} />
                <Button label="See the report" variant="secondary" onPress={() => router.push(importReportRoute(sessionId))} />
                <Button label="Share the import report" variant="ghost" loading={sharing} onPress={() => void shareReport()} />
                <Button label={`See your ${clientLabel.toLowerCase()}s`} onPress={() => router.replace('/clients' as Href)} />
                <Button label="Back to imports" variant="ghost" onPress={() => router.replace(IMPORT_HUB_ROUTE)} />
              </View>
            ) : null}

            {progress?.status === 'failed' ? (
              <View style={importStyles.stack}>
                <Text variant="subheading" tone="danger" accessibilityRole="header">
                  The import stopped part way
                </Text>
                <Text variant="bodySmall" tone="secondary">
                  {progress.error_message?.trim() || 'No details came back.'}
                </Text>
                {progress.can_retry ? (
                  <>
                    <Text variant="bodySmall">
                      Nothing was lost. Try again carries on from where it stopped. Or undo what it added from your
                      imports.
                    </Text>
                    <Button label={retrying ? 'Starting again…' : 'Try again'} loading={retrying} disabled={retrying} onPress={() => void tryAgain()} />
                    {retryError ? <ImportBanner tone="danger">{retryError}</ImportBanner> : null}
                  </>
                ) : (
                  <Text variant="bodySmall">
                    Anything added before it stopped is still in your account. Undo it from your imports, then start a
                    new import.
                  </Text>
                )}
                <Button label="Back to imports" variant="secondary" onPress={() => router.replace(IMPORT_HUB_ROUTE)} />
              </View>
            ) : null}
          </View>
        </Card>
      ) : null}
    </View>
  );
}
