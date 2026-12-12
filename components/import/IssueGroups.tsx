import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { importErrorMessage, useImportApi } from '@/lib/import/api';
import type { IssueGroup, IssueRowShown } from '@/lib/import/types';
import { inClientWords, ISSUE_DECISION_LABELS } from '@/lib/import/validate-step';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

const PAGE = 25;

/**
 * What the check found, one card per kind with its count (web `IssueGroups`; review U16, B12, U22).
 * Opening one reads its rows, 25 at a time; a row that needs a choice carries it, and deciding it
 * changes that row in place.
 */
export function IssueGroups({
  sessionId,
  groups,
  clientLabel,
  disabled,
  onViewRow,
  onDecided,
}: {
  sessionId: string;
  groups: readonly IssueGroup[];
  clientLabel: string;
  disabled: boolean;
  onViewRow: (row: { fileId: string; row: number; filename: string }) => void;
  onDecided: () => void;
}) {
  return (
    <View style={importStyles.stack}>
      {groups.map((g) => (
        <GroupCard key={g.type} group={g} {...{ sessionId, clientLabel, disabled, onViewRow, onDecided }} />
      ))}
    </View>
  );
}

function GroupCard({
  sessionId,
  group,
  clientLabel,
  disabled,
  onViewRow,
  onDecided,
}: {
  sessionId: string;
  group: IssueGroup;
  clientLabel: string;
  disabled: boolean;
  onViewRow: (row: { fileId: string; row: number; filename: string }) => void;
  onDecided: () => void;
}) {
  const api = useImportApi();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<IssueRowShown[] | null>(null);
  const [total, setTotal] = useState(group.count);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (offset: number) => {
      setBusy('load');
      setError(null);
      try {
        const data = await api.issueRows(sessionId, group.type, offset, PAGE);
        setTotal(data.total);
        setRows((prev) => (offset === 0 ? data.rows : [...(prev ?? []), ...data.rows]));
      } catch (e) {
        setError(importErrorMessage(e, 'We could not load these rows. Please try again.'));
      } finally {
        setBusy(null);
      }
    },
    [api, sessionId, group.type],
  );

  async function decide(row: IssueRowShown, decision: 'skip' | 'import_anyway') {
    if (disabled || busy || row.user_decision === decision) return;
    setBusy(row.id);
    setError(null);
    try {
      await api.decideIssue(sessionId, row.id, decision);
      setRows((prev) => (prev ?? []).map((r) => (r.id === row.id ? { ...r, user_decision: decision } : r)));
      onDecided();
    } catch (e) {
      setError(importErrorMessage(e, 'Your choice was not saved. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  const label = inClientWords(group.label, clientLabel);
  return (
    <Card padded testID={`import-issues-${group.type}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}: ${group.count}. ${open ? 'Hide rows' : 'View rows'}`}
        onPress={() => {
          if (!open && rows === null) void load(0);
          setOpen(!open);
        }}
        style={styles.head}>
        <View style={styles.grow}>
          <Text variant="label">{label}</Text>
          <Text variant="caption" tone="muted">
            {`${group.count.toLocaleString('en-GB')} ${group.count === 1 ? 'row' : 'rows'}${group.leaves_out ? ', left out' : ''}`}
          </Text>
        </View>
        <Text variant="bodySmall" color={colors.brand}>
          {open ? 'Hide rows' : 'View rows'}
        </Text>
      </Pressable>
      {open ? (
        <View>
          {error ? <ImportBanner tone="danger">{error}</ImportBanner> : null}
          {rows === null && !error ? <ActivityIndicator color={colors.brand} accessibilityLabel="Loading rows" /> : null}
          {(rows ?? []).map((r) => (
            <View key={r.id} style={[styles.issue, { borderTopColor: colors.border }]}>
              <Text variant="bodySmall">
                {r.sheet_row !== null ? `Row ${r.sheet_row.toLocaleString('en-GB')}, ${r.filename}: ${r.message}` : r.message}
              </Text>
              <View style={importStyles.row}>
                {r.decisions.map((d) => (
                  <Chip
                    key={d}
                    label={ISSUE_DECISION_LABELS[d] ?? d}
                    selected={(r.user_decision ?? (group.type === 'already_in_resneo' ? 'skip' : null)) === d}
                    disabled={disabled || busy === r.id}
                    onPress={() => void decide(r, d)}
                  />
                ))}
                {r.row_number !== null ? (
                  <Button
                    label="View row"
                    size="sm"
                    variant="ghost"
                    onPress={() => onViewRow({ fileId: r.file_id, row: r.row_number!, filename: r.filename })}
                  />
                ) : null}
              </View>
            </View>
          ))}
          {rows !== null && rows.length < total ? (
            <View style={importStyles.between}>
              <Text variant="caption" tone="muted">
                {`${rows.length.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')} shown`}
              </Text>
              <Button label="Show more" size="sm" variant="secondary" loading={busy === 'load'} disabled={busy !== null} onPress={() => void load(rows.length)} />
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  grow: { flex: 1 },
  issue: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm, gap: spacing.xs },
});
