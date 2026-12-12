import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { ImportStepFrame } from '@/components/import/ImportStepFrame';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { ListSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { importErrorCode, importErrorMessage, useImportApi } from '@/lib/import/api';
import type { ReportLine, ReportPage } from '@/lib/import/types';
import { shareTextFile } from '@/lib/share/share-text-file';
import { useToast } from '@/providers/ToastProvider';
import { useTheme } from '@/theme/useTheme';

const PAGE = 50;

/**
 * The plain import report (web `ReportClient`; review B15): one card per row of the owner's
 * files, what happened and why, with the report and each file's rows not imported to share.
 */
export default function ImportReportScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  return (
    <ImportStepFrame title="Import report">
      <ImportReport sessionId={String(sessionId)} />
    </ImportStepFrame>
  );
}

function ImportReport({ sessionId }: { sessionId: string }) {
  const api = useImportApi();
  const toast = useToast();
  const { colors } = useTheme();
  const [page, setPage] = useState<ReportPage | null>(null);
  const [offset, setOffset] = useState(0);
  const [leftOutOnly, setLeftOutOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The import's files have been deleted, so there is nothing to report from (web review B16). */
  const [gone, setGone] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const p = await api.reportRows(sessionId, offset, leftOutOnly);
        if (live) {
          setPage(p);
          setError(null);
        }
      } catch (e) {
        if (!live) return;
        const message = importErrorMessage(e, 'We could not build the report. Please try again.');
        if (importErrorCode(e) === 'IMPORT_FILES_DELETED') setGone(message);
        else setError(message);
      }
    })();
    return () => {
      live = false;
    };
  }, [api, sessionId, offset, leftOutOnly]);

  async function share(key: string, load: () => Promise<string>, filename: string) {
    setSharing(key);
    try {
      const body = await load();
      const res = await shareTextFile({ filename, body, mimeType: 'text/csv', uti: 'public.comma-separated-values-text', dialogTitle: filename });
      if (!res.ok && res.reason !== 'web-download') toast.error('The file could not be shared. Please try again.');
    } catch (e) {
      toast.error(importErrorMessage(e, 'The file could not be loaded. Please try again.'));
    }
    setSharing(null);
  }

  const tone = (o: ReportLine['outcome']) => (o === 'Left out' ? colors.warning : o === 'Imported' ? colors.success : undefined);

  if (gone) {
    return (
      <View style={importStyles.stack}>
        <Text variant="heading">The import report</Text>
        <ImportBanner tone="info">{gone}</ImportBanner>
      </View>
    );
  }

  return (
    <View style={importStyles.stack}>
      <View style={importStyles.tight}>
        <Text variant="heading">The import report</Text>
        <Text variant="bodySmall" tone="secondary">
          One line for each row of your files: what happened to it, and why. Row numbers match your spreadsheet.
        </Text>
      </View>
      <Button
        label="Share the report"
        loading={sharing === 'report'}
        disabled={sharing !== null}
        onPress={() => void share('report', () => api.reportCsv(sessionId), `import-report-${sessionId.slice(0, 8)}.csv`)}
        fullWidth
      />
      {error ? <ImportBanner tone="danger">{error}</ImportBanner> : null}
      {!page && !error ? <ListSkeleton /> : null}
      {page && !page.finished ? (
        <ImportBanner tone="warning">This import has not finished, so a row with no problem is shown as Not known.</ImportBanner>
      ) : null}

      {page && page.files.some((f) => f.left_out > 0) ? (
        <Card padded>
          <View style={importStyles.stack}>
            <Text variant="label" accessibilityRole="header">
              Rows not imported
            </Text>
            <Text variant="bodySmall" tone="secondary">
              Each file&apos;s rows that were left out, in its own columns, with the reason at the end. Fix them and import
              that file.
            </Text>
            {page.files
              .filter((f) => f.left_out > 0)
              .map((f) => (
                <Button
                  key={f.file_id}
                  label={`${f.filename} (${f.left_out.toLocaleString('en-GB')})`}
                  variant="secondary"
                  size="sm"
                  loading={sharing === f.file_id}
                  disabled={sharing !== null}
                  onPress={() =>
                    void share(f.file_id, () => api.notImportedCsv(sessionId, f.file_id), `${f.filename.replace(/\.[^.]+$/, '')} - rows not imported.csv`)
                  }
                />
              ))}
          </View>
        </Card>
      ) : null}

      {page ? (
        <View style={importStyles.row} accessibilityRole="radiogroup" accessibilityLabel="Which rows to show">
          <Chip
            label={`Every row (${page.all_rows.toLocaleString('en-GB')})`}
            selected={!leftOutOnly}
            onPress={() => {
              setLeftOutOnly(false);
              setOffset(0);
            }}
          />
          <Chip
            label={`Rows left out (${page.left_out.toLocaleString('en-GB')})`}
            selected={leftOutOnly}
            onPress={() => {
              setLeftOutOnly(true);
              setOffset(0);
            }}
          />
        </View>
      ) : null}

      {page?.lines.map((l) => (
        <Card key={`${l.file_id}-${l.row}`} padded testID={`import-report-${l.file_id}-${l.row}`}>
          <View style={importStyles.tight}>
            <View style={importStyles.between}>
              <Text variant="caption" tone="muted">{`${l.filename}, row ${l.row}`}</Text>
              <Text variant="label" color={tone(l.outcome)}>
                {l.outcome}
              </Text>
            </View>
            {l.client ? <Text variant="bodyMedium">{l.client}</Text> : null}
            {l.when || l.service ? <Text variant="bodySmall">{[l.when, l.service].filter(Boolean).join(', ')}</Text> : null}
            {l.reason ? (
              <Text variant="caption" tone="secondary">
                {l.reason}
              </Text>
            ) : null}
          </View>
        </Card>
      ))}
      {page && page.lines.length === 0 ? (
        <Text variant="bodySmall" tone="muted">
          No rows to show.
        </Text>
      ) : null}

      {page && page.total > PAGE ? (
        <View style={importStyles.between}>
          <Button label="Previous" size="sm" variant="secondary" disabled={offset === 0} onPress={() => setOffset((o) => Math.max(0, o - PAGE))} />
          <Text variant="caption" tone="muted">{`${offset + 1} to ${Math.min(offset + PAGE, page.total)} of ${page.total.toLocaleString('en-GB')}`}</Text>
          <Button label="Next" size="sm" variant="secondary" disabled={offset + PAGE >= page.total} onPress={() => setOffset((o) => o + PAGE)} />
        </View>
      ) : null}
    </View>
  );
}
