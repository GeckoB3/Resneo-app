import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import {
  ERASURE_COPY,
  KEPT_NOTE_MAX,
  answeredToast,
  askedOnLabel,
  eraseConfirmMessage,
  erasureRequestsHeadline,
  keepPromptMessage,
} from '@/lib/guests/erasure-request-copy';
import { ApiError } from '@/lib/api/client';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import {
  useClientErasureRequests,
  useEraseClientForRequest,
  useKeepClientRecords,
  type ClientErasureRequestItem,
} from '@/lib/queries/useClientErasureRequests';
import { useToast } from '@/providers/ToastProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Erasure requests on the Clients list and the client's own screen (web PLAT-30, 2026-12-01; the
 * web's `ClientErasureRequests.tsx`, same words). A client who deleted their ResNeo account asked
 * each business they booked with to delete their details. Admins answer with "Erase this client"
 * (asked first; it cannot be undone) or "Keep their records" with a short reason. Other team members
 * see the request and that an admin can answer it. A refusal (account credit or a live membership,
 * or someone else answered first) shows the server's own sentence under the request.
 */

/** How many requests the Clients list shows before "Show all". */
export const ERASURE_ROWS_SHOWN = 3;

function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : ERASURE_COPY.failed;
}

/** Answered by someone else, or gone: the request leaves the screen as it is read again. */
function requestGone(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 409 || error.status === 404) && !isEraseBlocked(error);
}

function isEraseBlocked(error: ApiError): boolean {
  const body = error.body as { code?: unknown } | undefined;
  return body?.code === 'erase_blocked';
}

/** The two answers for one request, each asked first, or the admin-only line for anyone else. */
function RequestActions({
  request,
  canResolve,
  onErased,
}: {
  request: ClientErasureRequestItem;
  canResolve: boolean;
  /** After "Erase this client" succeeded, e.g. leave the client's screen. */
  onErased?: () => void;
}) {
  const { colors } = useTheme();
  const toast = useToast();
  const erase = useEraseClientForRequest();
  const keep = useKeepClientRecords();
  const [confirmingErase, setConfirmingErase] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  if (!canResolve) {
    return (
      <Text variant="caption" tone="secondary" testID="erasure-admin-only">
        {ERASURE_COPY.adminOnly}
      </Text>
    );
  }

  const busy = erase.isPending || keep.isPending;
  const trimmed = note.trim();

  const runErase = async () => {
    setNotice(null);
    try {
      await erase.mutateAsync(request.id);
      setConfirmingErase(false);
      hapticSuccess();
      toast.success(answeredToast(request.client_name, 'erased'));
      onErased?.();
    } catch (e) {
      setConfirmingErase(false);
      hapticWarning();
      setNotice(messageOf(e));
      // The row (or strip) goes as the requests are read again, so say it where it stays seen.
      if (requestGone(e)) toast.info(messageOf(e));
    }
  };

  const runKeep = async () => {
    if (!trimmed || trimmed.length > KEPT_NOTE_MAX) return;
    setNotice(null);
    try {
      await keep.mutateAsync({ requestId: request.id, note: trimmed });
      setKeeping(false);
      setNote('');
      hapticSuccess();
      toast.success(answeredToast(request.client_name, 'kept'));
    } catch (e) {
      setKeeping(false);
      hapticWarning();
      setNotice(messageOf(e));
      // The row (or strip) goes as the requests are read again, so say it where it stays seen.
      if (requestGone(e)) toast.info(messageOf(e));
    }
  };

  return (
    <View style={styles.actionsWrap}>
      <View style={styles.actions}>
        <Button
          label={ERASURE_COPY.eraseLabel}
          variant="danger"
          size="sm"
          disabled={busy}
          loading={erase.isPending}
          onPress={() => {
            setNotice(null);
            setConfirmingErase(true);
          }}
          testID={`erasure-erase-${request.id}`}
        />
        <Button
          label={ERASURE_COPY.keepLabel}
          variant="secondary"
          size="sm"
          disabled={busy}
          onPress={() => {
            setNotice(null);
            setKeeping(true);
          }}
          testID={`erasure-keep-${request.id}`}
        />
      </View>
      {notice ? (
        <Text
          variant="bodySmall"
          color={colors.danger}
          accessibilityRole="alert"
          testID={`erasure-notice-${request.id}`}>
          {notice}
        </Text>
      ) : null}

      <ConfirmSheet
        visible={confirmingErase}
        title={ERASURE_COPY.eraseTitle}
        message={eraseConfirmMessage(request.client_name)}
        confirmLabel={ERASURE_COPY.eraseLabel}
        loading={erase.isPending}
        onConfirm={() => void runErase()}
        onClose={() => {
          if (!erase.isPending) setConfirmingErase(false);
        }}
      />

      <Sheet
        visible={keeping}
        onClose={() => {
          if (!keep.isPending) setKeeping(false);
        }}>
        <View style={styles.sheetBody} testID="erasure-keep-sheet">
          <Text variant="subheading">{ERASURE_COPY.keepTitle}</Text>
          <Text variant="bodySmall" tone="secondary">
            {keepPromptMessage(request.client_name)}
          </Text>
          <Input
            label={ERASURE_COPY.keepReasonLabel}
            placeholder={ERASURE_COPY.keepPlaceholder}
            value={note}
            onChangeText={setNote}
            maxLength={KEPT_NOTE_MAX}
            multiline
            testID="erasure-keep-reason"
          />
          <View style={styles.sheetActions}>
            <Button
              label="Cancel"
              variant="secondary"
              style={styles.flex1}
              disabled={keep.isPending}
              onPress={() => setKeeping(false)}
            />
            <Button
              label={ERASURE_COPY.keepLabel}
              style={styles.flex1}
              loading={keep.isPending}
              disabled={!trimmed || keep.isPending}
              onPress={() => void runKeep()}
              testID="erasure-keep-confirm"
            />
          </View>
        </View>
      </Sheet>
    </View>
  );
}

/** The Clients list: every open request, each with its client, when they asked and the two answers. */
export function ClientErasureRequestsBox({ onOpenClient }: { onOpenClient?: (guestId: string) => void }) {
  const { colors } = useTheme();
  const query = useClientErasureRequests();
  const [expanded, setExpanded] = useState(false);
  const state = query.data;
  if (!state || state.requests.length === 0) return null;
  const rows = expanded ? state.requests : state.requests.slice(0, ERASURE_ROWS_SHOWN);

  return (
    <View
      testID="client-erasure-requests-box"
      accessibilityLabel={ERASURE_COPY.boxLabel}
      style={[styles.card, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      <Text variant="bodyMedium">{erasureRequestsHeadline(state.requests.length)}</Text>
      <Text variant="caption" tone="secondary">
        {ERASURE_COPY.boxIntro}
      </Text>
      {rows.map((r, i) => (
        <View
          key={r.id}
          testID="client-erasure-request-row"
          style={[styles.row, i > 0 ? { borderTopColor: colors.warning, borderTopWidth: StyleSheet.hairlineWidth } : null]}>
          {onOpenClient ? (
            <Pressable
              accessibilityRole="link"
              accessibilityHint="Opens this client's record"
              onPress={() => onOpenClient(r.guest_id)}
              hitSlop={6}>
              <Text variant="bodyMedium" color={colors.brand}>
                {r.client_name}
              </Text>
            </Pressable>
          ) : (
            <Text variant="bodyMedium">{r.client_name}</Text>
          )}
          <Text variant="caption" tone="secondary">
            {askedOnLabel(r.requested_at)}
          </Text>
          <RequestActions request={r} canResolve={state.canResolve} />
        </View>
      ))}
      {!expanded && state.requests.length > ERASURE_ROWS_SHOWN ? (
        <Button
          label={`Show all ${state.requests.length}`}
          variant="ghost"
          size="sm"
          onPress={() => setExpanded(true)}
          style={styles.showAll}
        />
      ) : null}
    </View>
  );
}

/** The client's own screen: the request about them, if one is open. */
export function ClientErasureRequestStrip({ guestId, onErased }: { guestId: string; onErased?: () => void }) {
  const { colors } = useTheme();
  const query = useClientErasureRequests(guestId);
  const state = query.data;
  const request = state?.requests[0];
  if (!state || !request) return null;
  const asked = askedOnLabel(request.requested_at);

  return (
    <View
      testID="client-erasure-request-strip"
      accessibilityRole="summary"
      style={[styles.strip, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      <Text variant="bodyMedium">{ERASURE_COPY.stripTitle}</Text>
      <Text variant="bodySmall" tone="secondary">
        {asked ? `${asked}. ${ERASURE_COPY.stripBody}` : ERASURE_COPY.stripBody}
      </Text>
      <RequestActions request={request} canResolve={state.canResolve} onErased={onErased} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.md, gap: spacing.sm },
  strip: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
  row: { gap: spacing.xs, paddingTop: spacing.sm },
  actionsWrap: { gap: spacing.xs, paddingTop: spacing.xxs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  showAll: { alignSelf: 'flex-start' },
  sheetBody: { gap: spacing.md },
  sheetActions: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.sm },
  flex1: { flex: 1 },
});
