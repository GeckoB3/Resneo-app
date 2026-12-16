import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { HubRemindersBanner } from '@/components/import/HubRemindersBanner';
import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { ImportStepFrame } from '@/components/import/ImportStepFrame';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { ErrorState } from '@/components/ui/ErrorState';
import { ListSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { clientSharingCopy } from '@/lib/collective-area/client-sharing-copy';
import { importSharingNote } from '@/lib/collective-area/client-sharing-lines';
import { importErrorMessage } from '@/lib/import/api';
import { useClientSharingSummary } from '@/lib/queries/useClientSharing';
import {
  importReportRoute,
  canContinue,
  continueStep,
  canResume,
  formatImportDateTime,
  importedCountsLine,
  importStepRoute,
  canUndo,
  isComplete,
  undoLabel,
  statusLabel,
  statusTone,
} from '@/lib/import/session-status';
import { describeImportUndoKept } from '@/lib/import/undo-summary';
import {
  useDeleteImportSession,
  useImportSessions,
  useStartImportSession,
  useUndoImportSession,
  type ImportSessionRow,
} from '@/lib/queries/useImportSessions';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Data import (web `/dashboard/import`, `ImportHub.tsx`): past imports with their status, what
 * each brought in, the 24-hour Undo, the report, Continue or Resume, Delete, and Start new
 * import. Admin only, as on the web.
 */
export default function ImportHubScreen() {
  return (
    <ImportStepFrame title="Import">
      <ImportHub />
    </ImportStepFrame>
  );
}

type Pending = { kind: 'undo' | 'delete'; session: ImportSessionRow };

function ImportHub() {
  const router = useRouter();
  const sharingNote = importSharingNote(useClientSharingSummary().data);
  const { terminology } = useVenueContext();
  const clientWord = terminology.client.trim().toLowerCase() || 'client';
  const sessions = useImportSessions();
  const start = useStartImportSession();
  const undo = useUndoImportSession();
  const remove = useDeleteImportSession();
  const [error, setError] = useState<string | null>(null);
  const [undoNotice, setUndoNotice] = useState<string[] | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  async function startNew() {
    setError(null);
    try {
      const created = await start.mutateAsync();
      if (created?.id) router.push(importStepRoute(created.id, 'upload'));
    } catch (e) {
      setError(importErrorMessage(e, 'The import could not be started. Please try again.'));
    }
  }

  async function runPending() {
    const p = pending;
    if (!p) return;
    setError(null);
    setUndoNotice(null);
    if (p.kind === 'undo') {
      try {
        const res = await undo.mutateAsync(p.session.id);
        setUndoNotice(['Import undone.', ...describeImportUndoKept(res?.undo_summary ?? null, clientWord)]);
      } catch (e) {
        setError(importErrorMessage(e, 'Undo could not finish. Please try again.'));
      }
    } else {
      try {
        await remove.mutateAsync(p.session.id);
      } catch (e) {
        setError(importErrorMessage(e, 'That import could not be removed. Please try again.'));
      }
    }
    setPending(null);
  }

  const list = sessions.data?.sessions ?? [];

  return (
    <View style={importStyles.stack}>
      <View style={importStyles.tight}>
        <Text variant="heading">Import clients and bookings</Text>
        <Text variant="bodySmall" tone="secondary">
          Bring in your clients and appointments from your old booking system. Upload its spreadsheet exports and we
          walk you through the rest.
        </Text>
      </View>
      <Button label="Start new import" onPress={() => void startNew()} loading={start.isPending} fullWidth />

      {(() => {
        const held = list.find((s) => (s.reminders_off ?? 0) > 0);
        return held ? (
          <HubRemindersBanner key={held.id} sessionId={held.id} count={held.reminders_off ?? 0} importedOn={held.completed_at} />
        ) : null;
      })()}

      {/* In a collective: share one client list rather than import a copy at each business. */}
      {sharingNote ? (
        <ImportBanner
          tone="info"
          testID="client-sharing-import-note"
          action={
            sharingNote.kind === 'offer'
              ? {
                  label: clientSharingCopy('cs.import.offerLink'),
                  onPress: () => router.push(sharingNote.href as Href),
                }
              : undefined
          }>
          <Text variant="bodySmall">
            {sharingNote.kind === 'on' ? clientSharingCopy('cs.import.on') : clientSharingCopy('cs.import.offer')}
          </Text>
        </ImportBanner>
      ) : null}

      {error ? <ImportBanner tone="danger">{error}</ImportBanner> : null}
      {undoNotice && !error ? (
        <ImportBanner tone={undoNotice.length > 1 ? 'warning' : 'success'} title={undoNotice[0]}>
          {undoNotice.slice(1).map((line) => (
            <Text key={line} variant="bodySmall">
              {line}
            </Text>
          ))}
        </ImportBanner>
      ) : null}

      {sessions.isLoading ? (
        <ListSkeleton />
      ) : sessions.isError ? (
        <ErrorState
          message={importErrorMessage(sessions.error, 'Your imports could not be loaded.')}
          onRetry={() => void sessions.refetch()}
        />
      ) : list.length === 0 ? (
        <Card padded>
          <Text variant="bodySmall" tone="secondary">
            No imports yet. Start a new import to upload your files.
          </Text>
        </Card>
      ) : (
        list.map((s) => (
          <SessionCard
            key={s.id}
            session={s}
            clientWord={clientWord}
            clientLabel={terminology.client}
            deleting={remove.isPending && pending?.session.id === s.id}
            onContinue={() => router.push(importStepRoute(s.id, continueStep(s)))}
            onResume={() => router.push(importStepRoute(s.id, 'importing'))}
            onReport={() => router.push(importReportRoute(s.id))}
            onUndo={() => setPending({ kind: 'undo', session: s })}
            onDelete={() => setPending({ kind: 'delete', session: s })}
          />
        ))
      )}

      <ConfirmSheet
        visible={pending !== null}
        title={pending?.kind === 'undo' ? 'Undo this import?' : 'Remove this import from the list?'}
        message={
          pending?.kind === 'undo'
            ? `This takes out what the import added and puts back any ${clientWord}s it updated. A ${clientWord} who has bookings, forms or files that did not come from this import is kept, and you will be told who.`
            : 'Its uploaded files are deleted too. Nothing in your business changes.'
        }
        confirmLabel={pending?.kind === 'undo' ? 'Undo import' : 'Remove'}
        destructive
        loading={undo.isPending || remove.isPending}
        onConfirm={() => void runPending()}
        onClose={() => {
          if (!undo.isPending && !remove.isPending) setPending(null);
        }}
      />
    </View>
  );
}

function SessionCard({
  session: s,
  clientWord,
  clientLabel,
  deleting,
  onContinue,
  onResume,
  onReport,
  onUndo,
  onDelete,
}: {
  session: ImportSessionRow;
  clientWord: string;
  clientLabel: string;
  deleting: boolean;
  onContinue: () => void;
  onResume: () => void;
  onReport: () => void;
  onUndo: () => void;
  onDelete: () => void;
}) {
  const { colors } = useTheme();
  const complete = isComplete(s);
  const files = s.filenames ?? [];
  const showCounts = complete && !s.undone_at && !s.undo_incomplete;
  const undoOpen = canUndo(s);
  const undoWindowOpen = undoOpen && (s.undo_kind ?? 'window') === 'window' && Boolean(s.undo_available_until);
  return (
    <Card padded testID={`import-session-${s.id}`}>
      <View style={importStyles.tight}>
        <Text variant="bodyMedium">{formatImportDateTime(s.created_at)}</Text>
        {files.length > 0 ? (
          <Text variant="bodySmall" tone="secondary" numberOfLines={2}>
            {`${files.slice(0, 2).join(', ')}${files.length > 2 ? ` and ${files.length - 2} more` : ''}`}
          </Text>
        ) : null}
        <View style={importStyles.row}>
          <Badge label={statusLabel(s)} tone={statusTone(s)} />
          {showCounts ? (
            <Text variant="caption" tone="secondary">
              {importedCountsLine(s, clientLabel)}
            </Text>
          ) : null}
        </View>
        {complete && !s.undone_at && s.undo_incomplete ? (
          <Text variant="caption" tone="danger">
            Undo did not finish, so part of this import has already been taken out. Press Undo again to finish it.
          </Text>
        ) : null}
        {describeImportUndoKept(s.undo_summary ?? null, clientWord).map((line) => (
          <Text key={line} variant="caption" tone="secondary">
            {line}
          </Text>
        ))}
        {undoWindowOpen ? (
          <Text variant="caption" color={colors.warning}>
            {`Undo available until ${formatImportDateTime(s.undo_available_until as string)}`}
          </Text>
        ) : null}
      </View>
      <View style={[importStyles.row, styles.actions]}>
        {canContinue(s) ? <Button label="Continue" size="sm" variant="secondary" onPress={onContinue} /> : null}
        {canResume(s) ? <Button label="Resume import" size="sm" onPress={onResume} /> : null}
        {complete || (s.status === 'failed' && s.undo_available_until) ? (
          <Button label="Report" size="sm" variant="secondary" onPress={onReport} />
        ) : null}
        {undoOpen ? <Button label={undoLabel(s)} size="sm" variant="secondary" onPress={onUndo} /> : null}
        {s.delete_allowed !== false ? <Button label="Delete" size="sm" variant="ghost" loading={deleting} onPress={onDelete} /> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: { marginTop: spacing.md },
});
