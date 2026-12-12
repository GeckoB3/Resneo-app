import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { ReadPreviewCard } from '@/components/import/ReadPreviewCard';
import { ImportStepFrame } from '@/components/import/ImportStepFrame';
import { SplitEditorSheet } from '@/components/import/SplitEditorSheet';
import { ValueMapPanel } from '@/components/import/ValueMapPanel';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { ListSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { importErrorMessage, useImportApi } from '@/lib/import/api';
import { positionalSplitParts, type SplitDraft } from '@/lib/import/mapping-edits';
import { labelForFieldKey, offeredFieldsForFileType } from '@/lib/import/schema-fields';
import { importStepRoute } from '@/lib/import/session-status';
import type { ImportFile, MappingRow } from '@/lib/import/types';
import { savedWords, useImportAutosave } from '@/lib/import/useImportAutosave';
import { isValueMapTarget, valueMapFromRows, type ValueMapEntry } from '@/lib/import/value-map';
import { useVenueContext } from '@/providers/VenueProvider';

/**
 * Step 3, Review (web `ReviewStepClient`): how each column is used, file by file. Custom fields
 * take a name and type, split columns their parts, and a status column's own codes can be
 * matched to ResNeo's statuses. Every change is saved as it is made; changing which field a column
 * goes to is done on the Map step.
 */
export default function ReviewStepScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  return (
    <ImportStepFrame title="Review" sessionId={sessionId} step="review">
      <ReviewStep sessionId={String(sessionId)} />
    </ImportStepFrame>
  );
}

const ACTION_LABELS: Record<string, string> = {
  map: 'Imported',
  ignore: 'Not imported',
  custom: 'Custom field',
  split: 'Split into fields',
};

const FILE_KIND_WORDS: Record<string, string> = { clients: 'Client list', bookings: 'Booking history', staff: 'Staff list' };

const CUSTOM_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'A number' },
  { value: 'date', label: 'A date' },
  { value: 'boolean', label: 'Yes or no' },
];

function ReviewStep({ sessionId }: { sessionId: string }) {
  const api = useImportApi();
  const { terminology } = useVenueContext();
  const clientLower = terminology.client.toLowerCase();
  const [files, setFiles] = useState<ImportFile[]>([]);
  const [mappings, setMappings] = useState<MappingRow[]>([]);
  /** Each status column's values and how the import reads them, by mapping id (from the server). */
  const [valueRows, setValueRows] = useState<Record<string, ValueMapEntry[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [split, setSplit] = useState<{ mappingId: string; fileType: string; sample: string; draft: SplitDraft } | null>(null);
  const load = useCallback(async () => {
    const data = await api.getSession(sessionId);
    setFiles((data.files ?? []).filter((f) => f.file_type !== 'ignore'));
    setMappings(data.mappings ?? []);
    setValueRows(data.value_rows ?? {});
  }, [api, sessionId]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        await load();
      } catch (e) {
        setError(importErrorMessage(e, 'This import could not be loaded.'));
      }
      setLoading(false);
    })();
  }, [load]);

  const byFile = useMemo(() => {
    const map = new Map<string, MappingRow[]>();
    for (const m of mappings) map.set(m.file_id, [...(map.get(m.file_id) ?? []), m]);
    return map;
  }, [mappings]);

  /**
   * An edit here shows at once and is saved straight after (web review U7): each used to need its own
   * Save, and Continue dropped the ones without. `pending` holds what the server does not have yet.
   */
  const pending = useRef(new Map<string, Record<string, unknown>>());
  const autosave = useImportAutosave<null>(async () => {
    for (const [id, patch] of [...pending.current]) {
      await api.updateMapping(sessionId, id, patch);
      // Unless it was edited again while it was saving.
      if (pending.current.get(id) === patch) pending.current.delete(id);
    }
  });

  function edit(m: MappingRow, change: Partial<MappingRow>, patch: Record<string, unknown> | null) {
    if (!m.id) return;
    setMappings((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...change } : x)));
    if (!patch) return;
    pending.current.set(m.id, { ...pending.current.get(m.id), ...patch });
    autosave.queue.push(null);
  }

  function editCustom(m: MappingRow, change: { custom_field_name?: string; custom_field_type?: string }) {
    const name = (change.custom_field_name ?? m.custom_field_name ?? '').trim();
    const type = change.custom_field_type ?? m.custom_field_type ?? 'text';
    edit(m, change, name ? { action: 'custom', custom_field_name: name, custom_field_type: type, user_overridden: true } : null);
  }

  function applySplit() {
    const m = mappings.find((x) => x.id === split?.mappingId);
    if (!split || !m) return;
    // Each part keeps its place, so a skipped first part does not move the others (web review A13).
    const split_config = { separator: split.draft.separator || ' ', parts: positionalSplitParts(split.draft.parts) };
    if (split_config.parts.length === 0) return;
    edit(m, { split_config }, { action: 'split', split_config, user_overridden: true });
    setSplit(null);
  }

  function editValueRows(m: MappingRow, next: (rows: ValueMapEntry[]) => ValueMapEntry[]) {
    if (!m.id) return;
    const rows = next(valueRows[m.id] ?? []);
    setValueRows((prev) => ({ ...prev, [m.id!]: rows }));
    edit(m, {}, { value_map: valueMapFromRows(rows) });
  }

  if (loading) return <ListSkeleton />;

  return (
    <View style={importStyles.stack}>
      <View style={importStyles.tight}>
        <Text variant="heading">Review</Text>
        <Text variant="bodySmall" tone="secondary">
          Check how we read your file, and how each column is used, before we check every row. Your changes are saved as
          you make them.
        </Text>
      </View>
      {autosave.error ? (
        <ImportBanner tone="danger" action={{ label: 'Try again', onPress: () => void autosave.queue.flush() }}>
          {autosave.error}
        </ImportBanner>
      ) : error ? (
        <ImportBanner tone="danger">{error}</ImportBanner>
      ) : null}

      <ReadPreviewCard sessionId={sessionId} />
      {files.length > 0 ? (
        <Text variant="label" accessibilityRole="header">
          How each column is used
        </Text>
      ) : null}

      {files.length === 0 ? (
        <Text variant="bodySmall" tone="secondary">
          No files uploaded yet. Go back and add your files first.
        </Text>
      ) : (
        files.map((file) => {
          const sample0 = file.sample_rows?.[0] ?? {};
          return (
            <View key={file.id} style={importStyles.stack}>
              <View style={importStyles.tight}>
                <Text variant="subheading">{file.filename}</Text>
                <Text variant="caption" tone="muted">
                  {FILE_KIND_WORDS[file.file_type] ?? 'Not labelled yet'}
                </Text>
              </View>
              {(byFile.get(file.id) ?? []).map((m) => {
                const key = m.id ?? `${m.file_id}-${m.source_column}`;
                const fieldsInParts = (m.split_config?.parts ?? []).map((p) => p.field);
                const parts = fieldsInParts.filter(Boolean);
                return (
                  <Card key={key} padded testID={`import-review-${m.source_column}`}>
                    <View style={importStyles.stack}>
                      <View style={importStyles.tight}>
                        <View style={importStyles.between}>
                          <Text variant="bodyMedium">{m.source_column}</Text>
                          <Text variant="caption" tone="secondary">
                            {ACTION_LABELS[m.action] ?? m.action.replace(/_/g, ' ')}
                          </Text>
                        </View>
                        <Text variant="caption" tone="muted" numberOfLines={1}>
                          {sample0[m.source_column]?.trim() ? `For example: ${sample0[m.source_column]!.trim()}` : 'No example value'}
                        </Text>
                      </View>

                      {m.action === 'map' ? (
                        <Text variant="bodySmall">{`Goes to ${labelForFieldKey(m.target_field, file.file_type)}`}</Text>
                      ) : null}
                      {m.action === 'map' && m.target_field && isValueMapTarget(m.target_field) && m.id && (valueRows[m.id]?.length ?? 0) > 0 ? (
                        <ValueMapPanel
                          target={m.target_field}
                          rows={valueRows[m.id] ?? []}
                          onChangeRow={(idx, to) => editValueRows(m, (rows) => rows.map((r, i) => (i === idx ? { ...r, to } : r)))}
                        />
                      ) : null}

                      {m.action === 'custom' && m.id ? (
                        <View style={importStyles.stack}>
                          <Text variant="caption" tone="secondary">
                            {`Kept on the ${clientLower} as a custom field.`}
                          </Text>
                          <Input
                            label="Name"
                            maxLength={80}
                            value={m.custom_field_name ?? ''}
                            onChangeText={(name) => editCustom(m, { custom_field_name: name })}
                          />
                          <View style={importStyles.row} accessibilityLabel="What it holds">
                            {CUSTOM_TYPES.map((t) => (
                              <Chip
                                key={t.value}
                                label={t.label}
                                selected={(m.custom_field_type ?? 'text') === t.value}
                                onPress={() => editCustom(m, { custom_field_type: t.value })}
                              />
                            ))}
                          </View>
                        </View>
                      ) : null}

                      {m.action === 'split' && m.id ? (
                        <View style={importStyles.stack}>
                          <Text variant="caption" tone="secondary">
                            {`One cell is split into several ${clientLower} fields: ${
                              parts.length ? parts.map((p) => labelForFieldKey(p, file.file_type)).join(' + ') : 'none chosen yet'
                            }.`}
                          </Text>
                          <Button
                            label="Edit split"
                            size="sm"
                            variant="secondary"
                            onPress={() =>
                              setSplit({
                                mappingId: m.id!,
                                fileType: file.file_type,
                                sample: sample0[m.source_column] ?? '',
                                draft: {
                                  source: m.source_column,
                                  separator: m.split_config?.separator ?? ' ',
                                  parts: fieldsInParts.length ? fieldsInParts : [''],
                                },
                              })
                            }
                          />
                        </View>
                      ) : null}
                    </View>
                  </Card>
                );
              })}
            </View>
          );
        })
      )}

      <Text variant="caption" tone="muted">
        To change where a column goes, use the Map step.
      </Text>

      <View style={importStyles.between}>
        <Button label="Back" variant="secondary" disabled={autosave.leaving} onPress={() => void autosave.leaveTo(importStepRoute(sessionId, 'map'))} />
        <Button
          label={autosave.leaving ? 'Saving…' : 'Continue'}
          loading={autosave.leaving}
          disabled={autosave.leaving || files.length === 0}
          onPress={() => void autosave.leaveTo(importStepRoute(sessionId, 'references'))}
        />
      </View>

      <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
        {savedWords(autosave.state)}
      </Text>

      <SplitEditorSheet
        visible={split !== null}
        draft={split?.draft ?? null}
        fields={split ? offeredFieldsForFileType(split.fileType, new Set(split.draft.parts)) : []}
        sample={split?.sample ?? ''}
        onChange={(draft) => setSplit((prev) => (prev ? { ...prev, draft } : prev))}
        onApply={applySplit}
        onClose={() => setSplit(null)}
      />
    </View>
  );
}
