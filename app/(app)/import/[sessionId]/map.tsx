import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { ColumnMapper } from '@/components/import/ColumnMapper';
import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { ImportStepFrame } from '@/components/import/ImportStepFrame';
import { SplitEditorSheet } from '@/components/import/SplitEditorSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Input } from '@/components/ui/Input';
import { ListSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { importErrorMessage, useImportApi } from '@/lib/import/api';
import { computeAllFileRequirements } from '@/lib/import/map-requirements';
import {
  DATA_FILE_TYPES,
  dedupeMappings,
  defaultSplitDraft,
  filesNeedingAutoMap,
  firstSampleValue,
  readAutoMappedFileIds,
  withCustomField,
  withoutSplit,
  withSplit,
  type SplitDraft,
} from '@/lib/import/mapping-edits';
import { offeredFieldsForFileType } from '@/lib/import/schema-fields';
import { importStepRoute } from '@/lib/import/session-status';
import type { ImportFile, MappingRow } from '@/lib/import/types';
import { savedWords, useImportAutosave } from '@/lib/import/useImportAutosave';
import { useVenueContext } from '@/providers/VenueProvider';

/**
 * Step 2, Match your columns (web `MapStepClient`). Columns are matched to ResNeo fields automatically
 * on arrival (once per file, filling only what nothing maps yet); you check the result, change
 * anything, split a combined column or keep one as a custom field. Notes for the AI re-run the
 * matching on every file. Continue saves the mappings and needs every file's essentials.
 */
export default function MapStepScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  return (
    <ImportStepFrame title="Match your columns" sessionId={sessionId} step="map">
      <MapStep sessionId={String(sessionId)} />
    </ImportStepFrame>
  );
}

function MapStep({ sessionId }: { sessionId: string }) {
  const api = useImportApi();
  const { terminology } = useVenueContext();
  const clientLabel = terminology.client;
  const [files, setFiles] = useState<ImportFile[]>([]);
  const [mappings, setMappingRows] = useState<MappingRow[]>([]);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [askReplace, setAskReplace] = useState<{ count: number; run: () => void } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [splitDraft, setSplitDraft] = useState<SplitDraft | null>(null);
  const [instructions, setInstructions] = useState('');
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [instructionsBusy, setInstructionsBusy] = useState(false);
  const autoMapAttempted = useRef(false);

  // Each change is saved as it is made (web review U6): Back, the step bar or the phone's Back used to
  // drop everything done here since the screen opened.
  const autosave = useImportAutosave<MappingRow[]>(async (rows) => {
    await api.saveMappings(sessionId, dedupeMappings(rows));
  });
  const { queue } = autosave;
  /** The rows as last changed, for a second change before the screen has drawn the first. */
  const latest = useRef<MappingRow[]>([]);
  const setMappings = useCallback(
    (change: MappingRow[] | ((prev: MappingRow[]) => MappingRow[])) => {
      const next = typeof change === 'function' ? change(latest.current) : change;
      latest.current = next;
      setMappingRows(next);
      queue.push(next);
    },
    [queue],
  );

  const load = useCallback(async () => {
    const data = await api.getSession(sessionId);
    const loadedFiles = (data.files ?? []).filter((f) => f.file_type !== 'ignore');
    setFiles(loadedFiles);
    latest.current = data.mappings ?? [];
    setMappingRows(latest.current);
    if (loadedFiles[0]?.id) setActiveFileId((prev) => prev ?? loadedFiles[0]!.id);
    const saved = data.session?.session_settings?.ai_instructions;
    if (typeof saved === 'string') {
      setInstructions((prev) => (prev ? prev : saved));
      if (saved.trim()) setInstructionsOpen(true);
    }
    if (data.session?.ai_mapping_used) {
      setBanner('We matched your columns from their headings. Check them below.');
    }
    return {
      files: loadedFiles,
      mappings: data.mappings ?? [],
      autoMappedFileIds: readAutoMappedFileIds(data.session?.session_settings ?? null),
    };
  }, [api, sessionId]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const loaded = await load();
        if (!autoMapAttempted.current) {
          autoMapAttempted.current = true;
          const toMap = filesNeedingAutoMap(
            loaded.files.filter((f) => DATA_FILE_TYPES.has(f.file_type)),
            loaded.mappings,
            loaded.autoMappedFileIds,
          );
          if (toMap.length > 0) {
            setAiBusy(true);
            setBanner('Matching your columns…');
            setLoading(false);
            let anyMapped = false;
            for (const f of toMap) {
              try {
                const j = await api.aiMapFile(sessionId, f.id, 'fill');
                if (j.ok) anyMapped = true;
              } catch {
                // One file's failure leaves its columns for the owner to map.
              }
            }
            await load();
            setBanner(
              anyMapped
                ? 'We matched your columns. Check them below. Anything under Needs attention is not matched yet.'
                : 'We could not match your columns automatically. Choose where each one goes below.',
            );
            setAiBusy(false);
          }
        }
      } catch (e) {
        setError(importErrorMessage(e, 'This import could not be loaded.'));
        setAiBusy(false);
      }
      setLoading(false);
    })();
  }, [api, load, sessionId]);

  const activeFile = files.find((f) => f.id === activeFileId) ?? files[0] ?? null;
  const fields = useMemo(() => {
    if (!activeFile) return [];
    const inUse = new Set(
      mappings
        .filter((m) => m.file_id === activeFile.id)
        .flatMap((m) => [m.target_field ?? '', ...(m.split_config?.parts ?? []).map((x) => x.field)]),
    );
    return offeredFieldsForFileType(activeFile.file_type, inUse);
  }, [activeFile, mappings]);
  const requirements = useMemo(() => computeAllFileRequirements(files, mappings, clientLabel), [files, mappings, clientLabel]);
  const activeRequirements = requirements.find((r) => r.fileId === activeFile?.id) ?? null;
  const blockedFiles = requirements.filter((r) => !r.satisfied);
  const continueOpen = files.length > 0 && blockedFiles.length === 0;

  /** Matching again may replace what was changed by hand, so it asks first. */
  function replacing(fileIds: readonly string[], run: () => void) {
    const count = mappings.filter((m) => fileIds.includes(m.file_id) && m.user_overridden).length;
    if (count === 0) run();
    else setAskReplace({ count, run });
  }

  async function rerunForFile(fileId: string) {
    setAiBusy(true);
    setError(null);
    try {
      await queue.flush();
      const j = await api.aiMapFile(sessionId, fileId);
      await load();
      if (j.message) setBanner(j.message);
    } catch (e) {
      setError(importErrorMessage(e, 'We could not match your columns. Please try again.'));
    }
    setAiBusy(false);
  }

  async function saveInstructionsAndRerun() {
    setInstructionsBusy(true);
    setError(null);
    try {
      await queue.flush();
      await api.patchSettings(sessionId, { ai_instructions: instructions.trim() || null });
      setAiBusy(true);
      let failed = 0;
      setBanner('Matching your columns again with your notes…');
      for (const f of files.filter((x) => DATA_FILE_TYPES.has(x.file_type))) {
        try {
          await api.aiMapFile(sessionId, f.id);
        } catch {
          // Keep going: the other files still benefit.
          failed += 1;
        }
      }
      await load();
      setBanner(
        failed > 0
          ? 'We could not match every file again. Check the columns below.'
          : 'Columns matched again using your notes. Check the result below.',
      );
    } catch (e) {
      setError(importErrorMessage(e, 'Your notes were not saved. Please try again.'));
    }
    setAiBusy(false);
    setInstructionsBusy(false);
  }

  if (loading) return <ListSkeleton />;

  return (
    <View style={importStyles.stack}>
      <View style={importStyles.tight}>
        <Text variant="heading">Match your columns</Text>
        <Text variant="bodySmall" tone="secondary">
          We matched your columns to the details ResNeo keeps. Check the result, and change any that are wrong. A column
          that holds two things, like a full name, can be split. Your changes are saved as you make them.
        </Text>
      </View>

      {banner ? <ImportBanner tone="info">{banner}</ImportBanner> : null}
      {autosave.error ? (
        <ImportBanner tone="danger" action={{ label: 'Try again', onPress: () => void queue.flush() }}>
          {autosave.error}
        </ImportBanner>
      ) : error ? (
        <ImportBanner tone="danger">{error}</ImportBanner>
      ) : null}

      <Card padded>
        <View style={importStyles.stack}>
          <Button
            label={instructionsOpen ? 'Hide your notes' : 'Tell us about your file (optional)'}
            variant="ghost"
            onPress={() => setInstructionsOpen((v) => !v)}
          />
          {instructionsOpen ? (
            <>
              <Input
                value={instructions}
                onChangeText={setInstructions}
                multiline
                maxLength={2000}
                placeholder={'Anything that helps us map your file, like "the No. column is our client ID", "dates are month first" or "ignore the Balance column".'}
                accessibilityLabel="Notes about your file"
              />
              <Button
                label={instructionsBusy ? 'Matching…' : 'Save and match again'}
                loading={instructionsBusy}
                disabled={instructionsBusy || aiBusy}
                onPress={() => replacing(files.map((f) => f.id), () => void saveInstructionsAndRerun())}
              />
            </>
          ) : null}
        </View>
      </Card>

      <View style={importStyles.row}>
        {files.map((f) => {
          const ok = requirements.find((r) => r.fileId === f.id)?.satisfied !== false;
          return (
            <Chip
              key={f.id}
              label={`${ok ? '✓' : '!'} ${f.filename}`}
              selected={activeFile?.id === f.id}
              onPress={() => setActiveFileId(f.id)}
            />
          );
        })}
      </View>

      {activeFile && activeRequirements ? (
        <ImportBanner
          tone={activeRequirements.satisfied ? 'success' : 'warning'}
          title={activeRequirements.satisfied ? 'This file has everything it needs.' : 'Before you can continue, this file needs:'}>
          {activeRequirements.items.map((item) => (
            <View key={item.key} style={importStyles.tight}>
              <Text variant="bodySmall">{`${item.satisfied ? '✓' : '✗'} ${item.label}`}</Text>
              {item.hint ? (
                <Text variant="caption" tone="secondary">
                  {item.hint}
                </Text>
              ) : null}
            </View>
          ))}
        </ImportBanner>
      ) : null}

      {activeFile ? (
        <>
          <View style={importStyles.between}>
            <Text variant="label">{activeFile.filename}</Text>
            <Button
              label={aiBusy ? 'Matching…' : 'Match again'}
              size="sm"
              variant="secondary"
              loading={aiBusy}
              disabled={aiBusy}
              onPress={() => replacing([activeFile.id], () => void rerunForFile(activeFile.id))}
            />
          </View>
          {/* Matching saves its own answers: an edit made while it runs would be shown over. */}
          <View pointerEvents={aiBusy ? 'none' : 'auto'} style={aiBusy ? { opacity: 0.6 } : undefined}>
          <ColumnMapper
            file={activeFile}
            mappings={mappings}
            fields={fields}
            clientLabel={clientLabel}
            onChange={setMappings}
            onRequestSplit={(source) => setSplitDraft(defaultSplitDraft(mappings, activeFile, source))}
            onRemoveSplit={(source) => setMappings((prev) => withoutSplit(prev, activeFile.id, source))}
            onCreateCustomField={(source) => setMappings((prev) => withCustomField(prev, activeFile.id, source))}
          />
          </View>
        </>
      ) : null}

      <View style={importStyles.between}>
        <Button label="Back" variant="secondary" disabled={autosave.leaving} onPress={() => void autosave.leaveTo(importStepRoute(sessionId, 'upload'))} />
        <Button
          label={autosave.leaving ? 'Saving…' : 'Continue'}
          loading={autosave.leaving}
          disabled={autosave.leaving || aiBusy || !continueOpen}
          onPress={() => void autosave.leaveTo(importStepRoute(sessionId, 'review'))}
        />
      </View>
      <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
        {savedWords(autosave.state)}
      </Text>
      {!continueOpen && blockedFiles.length > 0 ? (
        <ImportBanner tone="warning" title="Almost there. These files still need something:">
          {blockedFiles.map((bf) => (
            <Button
              key={bf.fileId}
              variant="ghost"
              size="sm"
              label={`${bf.filename}: ${bf.items.filter((i) => !i.satisfied).map((i) => i.label).join(', ')}`}
              onPress={() => setActiveFileId(bf.fileId)}
            />
          ))}
        </ImportBanner>
      ) : null}

      <ConfirmSheet
        visible={askReplace !== null}
        title="Match these columns again?"
        message={`You have changed ${askReplace?.count === 1 ? '1 column' : `${askReplace?.count ?? 0} columns`} by hand. Matching again may replace ${askReplace?.count === 1 ? 'it' : 'them'}.`}
        confirmLabel="Match again"
        onConfirm={() => {
          askReplace?.run();
          setAskReplace(null);
        }}
        destructive={false}
        onClose={() => setAskReplace(null)}
      />

      <SplitEditorSheet
        visible={splitDraft !== null}
        draft={splitDraft}
        fields={fields}
        sample={splitDraft ? firstSampleValue(activeFile, splitDraft.source) : ''}
        onChange={setSplitDraft}
        onApply={() => {
          if (activeFile && splitDraft) setMappings((prev) => withSplit(prev, activeFile.id, splitDraft));
          setSplitDraft(null);
        }}
        onClose={() => setSplitDraft(null)}
      />
    </View>
  );
}
