import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { importErrorMessage, useImportApi } from '@/lib/import/api';
import type { AcceptableField, ExistingClientDecision, ExistingClientPage, ExistingClientRow } from '@/lib/import/types';
import { useTheme } from '@/theme/useTheme';

const DECISIONS: readonly (readonly [ExistingClientDecision, string])[] = [
  ['update_existing', 'Update this client'],
  ['add_new', 'Add as a new client'],
  ['skip', 'Skip this row'],
];

function fieldNote(f: ExistingClientRow['fields'][number]): string | null {
  if (f.key === 'visits') {
    if (f.state === 'added') return `Goes up to ${f.file}.`;
    if (f.state === 'kept') return `Keeps ${f.resneo}. Visits only go up.`;
    return null;
  }
  if (f.state === 'added') return 'Added, ResNeo had none.';
  if (f.state === 'kept') return 'Kept, your file has none.';
  return null;
}

/**
 * Clients already in ResNeo, one at a time (web `ExistingClientsPanel`; review C1, C9, E1): the file
 * beside the client it matched, a "Use file's" choice for a differing name, email or phone, and
 * one decision per row.
 */
export function ExistingClientsCard({
  sessionId,
  clientWord,
  disabled,
  onDecided,
}: {
  sessionId: string;
  clientWord: string;
  disabled?: boolean;
  onDecided: () => void;
}) {
  const api = useImportApi();
  const { colors } = useTheme();
  const [page, setPage] = useState<ExistingClientPage | null>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPage(await api.existingClients(sessionId, index, 1));
      setError(null);
    } catch (e) {
      setError(importErrorMessage(e, 'We could not load these clients.'));
    }
  }, [api, sessionId, index]);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const p = await api.existingClients(sessionId, index, 1);
        if (live) setPage(p);
      } catch (e) {
        if (live) setError(importErrorMessage(e, 'We could not load these clients.'));
      }
    })();
    return () => {
      live = false;
    };
  }, [api, sessionId, index]);

  async function save(row: ExistingClientRow, body: { decision?: ExistingClientDecision; accept?: AcceptableField[] }) {
    setBusy(true);
    try {
      await api.saveExistingClient(sessionId, { file_id: row.file_id, row_number: row.row_number, ...body });
      await load();
      onDecided();
    } catch (e) {
      setError(importErrorMessage(e, 'Your choice was not saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function decideAll(decision: 'update_existing' | 'skip') {
    setBusy(true);
    try {
      await api.decideIssueType(sessionId, 'existing_client', decision);
      await load();
      onDecided();
    } catch (e) {
      setError(importErrorMessage(e, 'Your choice was not saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (!page || page.total === 0) return error ? <ImportBanner tone="danger">{error}</ImportBanner> : null;
  const row = page.rows[0];
  const word = clientWord.toLowerCase();
  const locked = disabled || busy;

  return (
    <Card padded testID="import-existing-clients">
      <View style={importStyles.stack}>
        <View style={importStyles.tight}>
          <Text variant="label" accessibilityRole="header">
            {`${page.total} ${page.total === 1 ? `${word} is` : `${word}s are`} already in ResNeo`}
          </Text>
          <Text variant="caption" tone="secondary">
            {`Updating fills in only what ResNeo is missing. ${page.undecided > 0 ? `${page.undecided} still need a choice.` : 'Every row has a choice.'}`}
          </Text>
        </View>
        {error ? <ImportBanner tone="danger">{error}</ImportBanner> : null}
        {row ? (
          <View style={importStyles.stack}>
            <Text variant="bodySmall">
              {`${index + 1} of ${page.total}: spreadsheet row ${row.row_number}, ${row.file_name}, matched to ${row.matched_name}${
                row.via === 'email' ? ' by email' : row.via === 'phone' ? ' by phone' : row.via === 'external_id' ? ' by their old ID' : ''
              }.`}
            </Text>
            {row.fields.map((f) => (
              <View key={f.key} style={importStyles.tight}>
                <Text variant="caption" tone="muted">
                  {f.label}
                </Text>
                {f.state === 'differs' || f.state === 'same' ? (
                  <>
                    <Text variant="bodySmall">{`File: ${f.file ?? 'None'}`}</Text>
                    {f.state === 'differs' ? <Text variant="bodySmall">{`ResNeo: ${f.resneo ?? 'None'}`}</Text> : null}
                  </>
                ) : (
                  <Text variant="bodySmall">{f.key === 'visits' ? `File: ${f.file ?? 'None'}, ResNeo: ${f.resneo ?? 'None'}` : (f.file ?? f.resneo ?? '')}</Text>
                )}
                {fieldNote(f) ? (
                  <Text variant="caption" color={f.state === 'added' ? colors.success : undefined} tone={f.state === 'added' ? undefined : 'secondary'}>
                    {fieldNote(f)}
                  </Text>
                ) : null}
                {f.acceptable ? (
                  <Chip
                    label="Use file's"
                    selected={row.accept.includes(f.key as AcceptableField)}
                    disabled={locked || row.decision === 'skip' || row.decision === 'add_new'}
                    onPress={() => {
                      const k = f.key as AcceptableField;
                      const on = row.accept.includes(k);
                      void save(row, {
                        accept: on ? row.accept.filter((a) => a !== k) : [...row.accept, k],
                        ...(row.decision ? {} : { decision: 'update_existing' as const }),
                      });
                    }}
                  />
                ) : null}
              </View>
            ))}
            <View style={importStyles.tight} accessibilityRole="radiogroup" accessibilityLabel="For this row">
              <Text variant="label">For this row</Text>
              <View style={importStyles.row}>
                {DECISIONS.map(([value, label]) => (
                  <Chip
                    key={value}
                    label={label}
                    selected={row.decision === value}
                    disabled={locked}
                    onPress={() => {
                      if (row.decision !== value) void save(row, { decision: value });
                    }}
                  />
                ))}
              </View>
            </View>
            {page.total > 1 ? (
              <View style={importStyles.between}>
                <Button label="Previous" size="sm" variant="secondary" disabled={busy || index === 0} onPress={() => setIndex((i) => i - 1)} />
                <Button
                  label={`Next ${word}`}
                  size="sm"
                  disabled={busy || index + 1 >= page.total}
                  onPress={() => setIndex((i) => i + 1)}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={importStyles.row}>
          <Button label={`Fill in blanks for all ${page.total}`} size="sm" variant="secondary" disabled={locked} onPress={() => void decideAll('update_existing')} />
          <Button label={`Skip all ${page.total}`} size="sm" variant="secondary" disabled={locked} onPress={() => void decideAll('skip')} />
        </View>
      </View>
    </Card>
  );
}
