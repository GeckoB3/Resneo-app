import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BulkCreateSheet, type BulkResult } from '@/components/import/BulkCreateSheet';
import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { ImportStepFrame } from '@/components/import/ImportStepFrame';
import { MatchSheet } from '@/components/import/MatchSheet';
import { NameCard } from '@/components/import/NameCard';
import { ServiceCheckCard } from '@/components/import/ServiceCheckCard';
import { AddonCards, UnnamedCards } from '@/components/import/ServicesLeftovers';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { CollapsibleCard } from '@/components/ui/CollapsibleCard';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Text } from '@/components/ui/Text';
import { importErrorMessage } from '@/lib/import/api';
import { keptMatchLine, needsSkipConfirm, skipConfirmCopy } from '@/lib/import/kept-match-line';
import {
  ENTITY_TYPE,
  REFERENCE_TABS,
  bulkCreateOperations,
  createReferenceBody,
  currencySymbolFor,
  defaultCreateDraft,
  othersFor,
  type BulkRow,
  type CreateDraft,
  type ReferenceTab,
} from '@/lib/import/references';
import { SERVICE_FORM_FOR_IMPORT, handOffToServiceForm, type ServiceFormRequest } from '@/lib/import/service-handoff';
import {
  ADD_ALL_NOTE,
  SERVICE_CHANGED_NOTE,
  STEP_INTRO,
  STEP_TITLE,
  UNDO_NOTE,
  choiceFromRef,
  choicePayload,
  choiceWords,
  countWords,
  isUnnamed,
  serviceChangedTitle,
  stepBar,
  suggestionLine,
  tabWords,
  type ServiceChoice,
} from '@/lib/import/services-step-copy';
import { importStepRoute } from '@/lib/import/session-status';
import type { BookingReference, ServiceCheckCardData } from '@/lib/import/types';
import { useServicesStep } from '@/lib/import/useServicesStep';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

const NOT_SAVED = 'That was not saved. Please try again.';

/**
 * Step 4, Check your services (web `ReferencesStepClient`, plan section 6). Each name in the file is
 * matched to a service, an option or an add-on; then each service the appointments use is checked
 * against what the file says, and Continue opens once every one is.
 */
export default function ReferencesStepScreen() {
  const { sessionId: param } = useLocalSearchParams<{ sessionId: string }>();
  const sessionId = String(param);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { venue } = useVenueContext();
  const step = useServicesStep(sessionId, venue?.current_user_role === 'admin');
  const { api, refs, catalog, check, extract, defaults, reload, setError, setCheck, start } = step;
  const symbol = currencySymbolFor(venue?.currency);

  /** What is being saved: a name's or a service's id, or 'many'. */
  const [saving, setSaving] = useState<string | null>(null);
  const busy = saving !== null;
  const [pickedTab, setPickedTab] = useState<ReferenceTab | null>(null);
  // Decided names opened again with Change (U4): their controls show until a new choice is saved.
  const [reopened, setReopened] = useState<ReadonlySet<string>>(new Set());
  const [matching, setMatching] = useState<BookingReference | null>(null);
  const [creating, setCreating] = useState<{ refId: string; draft: CreateDraft } | null>(null);
  const [skipping, setSkipping] = useState<BookingReference | null>(null);
  const [confirmAccept, setConfirmAccept] = useState(false);
  const [bulk, setBulk] = useState<{ type: 'service' | 'staff'; rows: BulkRow[]; result: BulkResult | null } | null>(null);

  const services = catalog?.serviceItems ?? [];
  const named = refs.filter((r) => !isUnnamed(r));
  const openNames = named.filter((r) => !r.is_resolved);
  const ofType = (type: string) => named.filter((r) => r.reference_type === type);
  const tabs = REFERENCE_TABS.filter((t) => ofType(t.type).length > 0 || (t.type === 'service' && check?.applies));
  // The tab with names left to match, until the owner picks one.
  const autoTab = tabs.find((t) => ofType(t.type).some((r) => !r.is_resolved))?.type ?? tabs[0]?.type ?? 'service';
  const tab = pickedTab && tabs.some((t) => t.type === pickedTab) ? pickedTab : autoTab;
  // The names with the most appointments first.
  const toMatch = ofType(tab)
    .filter((r) => !r.is_resolved || reopened.has(r.id))
    .sort((a, b) => (b.booking_count ?? 0) - (a.booking_count ?? 0) || a.raw_value.localeCompare(b.raw_value));
  const waiting = toMatch.filter((r) => !r.is_resolved);
  const decided = ofType(tab)
    .filter((r) => r.is_resolved && !reopened.has(r.id))
    .sort((a, b) => a.raw_value.localeCompare(b.raw_value));
  const suggestions = waiting.filter((r) => r.ai_suggested_entity_id);
  const unsure = suggestions.filter((r) => r.ai_confidence === 'low');
  // Most of the file's services are new here: offer to add them together first.
  const addAllFirst = tab === 'service' && waiting.length >= 3 && services.length <= waiting.length;
  // The cards wait until every name is matched: until then they would keep changing.
  const matched = openNames.length === 0;
  const changed = matched ? (check?.services ?? []).filter((s) => s.changed && !s.checked) : [];
  const ready = check?.applies ? check.ready : step.resolved;
  const loaded = !step.loading && catalog !== null && check !== null;
  const refById = (id: string) => refs.find((r) => r.id === id);

  const nameOf = (type: string, id: string | null | undefined) => othersFor(type, catalog).find((o) => o.id === id)?.name ?? null;
  const suggestedName = (r: BookingReference) =>
    r.reference_type === 'service'
      ? choiceWords(choiceFromRef({ ...r, is_resolved: false }), services)
      : nameOf(r.reference_type, r.ai_suggested_entity_id);
  const decidedName = (r: BookingReference) =>
    r.reference_type === 'service' ? choiceWords(choiceFromRef(r), services) : nameOf(r.reference_type, r.resolved_entity_id);
  const detailOf = (r: BookingReference) => {
    const count = r.file_id && step.staffFileIds.has(r.file_id) ? 'From your staff list' : countWords(r.booking_count ?? 0, 'appointment');
    return `${count}. ${r.is_resolved ? keptMatchLine(r, decidedName(r)).text : suggestionLine(r, suggestedName(r))}`;
  };
  const close = (id: string) => setReopened((prev) => new Set([...prev].filter((x) => x !== id)));

  /** Saves one thing and reads the step again, or says why it could not. */
  async function save(key: string, work: () => Promise<unknown>, servicesChanged = false): Promise<boolean> {
    setSaving(key);
    setError(null);
    let ok = true;
    try {
      await work();
      await reload(servicesChanged);
      close(key);
      // Move on to what is left once this tab's names are done.
      if (!matched) setPickedTab(null);
    } catch (e) {
      ok = false;
      setError(importErrorMessage(e, NOT_SAVED));
    }
    setSaving(null);
    setMatching(null);
    return ok;
  }

  const map = (refId: string, body: Record<string, unknown>) =>
    void save(refId, () => api.resolveReference(sessionId, refId, { resolution_action: 'map', ...body }));

  function match(ref: BookingReference, choice: ServiceChoice) {
    map(
      ref.id,
      ref.reference_type === 'service' ? choicePayload(choice, ref) : { resolved_entity_id: choice.id, resolved_entity_type: ENTITY_TYPE[ref.reference_type] },
    );
  }

  async function skip(ref: BookingReference) {
    setSkipping(null);
    await save(ref.id, () => api.resolveReference(sessionId, ref.id, { resolution_action: 'skip' }));
  }

  /** Leaving out many appointments asks first (U4). */
  function askSkip(ref: BookingReference) {
    if (needsSkipConfirm(ref)) setSkipping(ref);
    else void skip(ref);
  }

  async function create(ref: BookingReference, draft: CreateDraft) {
    const added = await save(ref.id, () => api.resolveReference(sessionId, ref.id, createReferenceBody(ref, draft, venue?.currency)), true);
    if (added) setCreating(null);
  }

  async function looksRight(card: ServiceCheckCardData) {
    setSaving(card.service_id);
    setError(null);
    try {
      setCheck(await api.confirmService(sessionId, card.service_id, card.fingerprint));
    } catch (e) {
      setError(importErrorMessage(e, NOT_SAVED));
      await reload().catch(() => undefined);
    }
    setSaving(null);
  }

  function chooseOption(referenceId: string, optionId: string) {
    const ref = refById(referenceId);
    const choice = ref && choiceFromRef(ref);
    if (choice) map(referenceId, choicePayload({ ...choice, variantId: optionId }));
  }

  async function acceptSuggestions() {
    setConfirmAccept(false);
    let failed = 0;
    const operations = suggestions.map((r) => ({
      reference_id: r.id,
      action: 'map',
      accept_suggestion: true,
      resolved_entity_type: r.ai_suggested_entity_type ?? ENTITY_TYPE[r.reference_type],
    }));
    const saved = await save('many', async () => {
      failed = (await api.bulkReferences(sessionId, operations)).errors?.length ?? 0;
    });
    if (saved && failed > 0) setError(`${countWords(failed, 'suggestion')} could not be used. Match ${failed === 1 ? 'it' : 'them'} below.`);
  }

  function openBulk() {
    if (tab !== 'service' && tab !== 'staff') return;
    setBulk({ type: tab, result: null, rows: waiting.map((r) => ({ reference_id: r.id, selected: true, ...defaultCreateDraft(r, defaults[r.id]) })) });
  }

  async function runBulk() {
    if (!bulk) return;
    const operations = bulkCreateOperations(bulk.rows, bulk.type, venue?.currency);
    if (operations.length === 0) return;
    const outcome: { result?: BulkResult } = {};
    await save(
      'many',
      async () => {
        const res = await api.bulkReferences(sessionId, operations);
        outcome.result = { created: res.created ?? 0, errors: res.errors ?? [] };
      },
      true,
    );
    const { result } = outcome;
    // Only the rows that failed stay, to be put right and tried again. With no result nothing was
    // saved, and the message is on the page behind.
    setBulk((b) => (b && result ? { ...b, result, rows: b.rows.filter((r) => result.errors.some((e) => e.reference_id === r.reference_id)) } : null));
  }

  /** The Services screen's own form, or Set up with AI: what to read again on coming back. */
  const wentTo = useRef<'form' | 'setup' | null>(null);
  useFocusEffect(
    useCallback(() => {
      const from = wentTo.current;
      wentTo.current = null;
      if (from === 'setup') void start();
      if (from === 'form') void reload(true).catch(() => undefined);
    }, [start, reload]),
  );

  function openForm(request: ServiceFormRequest) {
    setError(null);
    wentTo.current = 'form';
    handOffToServiceForm(request);
    router.push(SERVICE_FORM_FOR_IMPORT as Href);
  }

  function openFullForm(ref: BookingReference, draft: CreateDraft) {
    openForm({
      kind: 'create',
      ...draft,
      // Matched to its name, and logged so Undo removes it. This reads the step again itself.
      onCreated: (serviceId) => {
        wentTo.current = null;
        setCreating(null);
        void save(
          ref.id,
          async () => {
            await api.resolveReference(sessionId, ref.id, {
              resolution_action: 'map',
              resolved_entity_id: serviceId,
              resolved_entity_type: ENTITY_TYPE.service,
            });
            await api.recordCreatedService(sessionId, serviceId);
          },
          true,
        );
      },
    });
  }

  const bar = check && stepBar(openNames.length, check);
  const footer = (
    <View style={[styles.bar, { backgroundColor: colors.surfaceRaised, borderTopColor: colors.border, paddingBottom: spacing.md + insets.bottom }]}>
      <View style={styles.flex} accessibilityLiveRegion="polite">
        {loaded && bar ? (
          <>
            <Text variant="label">{bar.text}</Text>
            <Text variant="caption" tone="secondary">
              {bar.note}
            </Text>
          </>
        ) : null}
      </View>
      <Button label="Continue" disabled={!loaded || !ready || busy} onPress={() => router.push(importStepRoute(sessionId, 'validate'))} />
    </View>
  );

  return (
    <ImportStepFrame title={STEP_TITLE} sessionId={sessionId} step="references" footer={footer}>
      <Text variant="bodySmall" tone="secondary">
        {STEP_INTRO}
      </Text>
      {step.error ? (
        <ImportBanner tone="danger" action={!step.loading && !loaded ? { label: 'Try again', onPress: () => void start() } : undefined}>
          {step.error}
        </ImportBanner>
      ) : null}

      {step.loading ? (
        <View style={importStyles.row} accessibilityRole="progressbar" accessibilityLabel="Reading your appointments and matching your services">
          <ActivityIndicator color={colors.brand} />
          <View style={styles.flex}>
            <Text variant="bodySmall">Reading your appointments and matching your services…</Text>
            <Text variant="caption" tone="muted">
              Large files can take a minute.
            </Text>
          </View>
        </View>
      ) : null}

      {loaded ? (
        <>
          {extract?.mode === 'no_booking_date_mapping' ? (
            <ImportBanner tone="warning">
              No column is matched to the booking date, so we could not read your services and staff. Choose one on the Map step.
            </ImportBanner>
          ) : refs.length === 0 ? (
            <ImportBanner tone="info">Your files have no appointments, so there are no services to check. You can continue.</ImportBanner>
          ) : null}

          {tabs.length > 0 ? (
            <View style={importStyles.row}>
              {tabs.map((t) => (
                <Chip key={t.type} label={tabWords(t.label, ofType(t.type), t.type === 'service')} selected={tab === t.type} onPress={() => setPickedTab(t.type)} />
              ))}
            </View>
          ) : null}

          {changed.map((s) => (
            <ImportBanner key={s.service_id} tone="warning" title={serviceChangedTitle(s.name)}>
              {SERVICE_CHANGED_NOTE}
            </ImportBanner>
          ))}

          {addAllFirst ? (
            <ImportBanner tone="info" title={`We found ${countWords(waiting.length, 'new service')} in your appointments`}>
              <View style={importStyles.stack}>
                <Text variant="bodySmall">{ADD_ALL_NOTE}</Text>
                <Button label={`Add all ${waiting.length} services`} disabled={busy} onPress={openBulk} />
                <Button
                  label="Set up from my old booking page"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => {
                    wentTo.current = 'setup';
                    router.push('/manage/services?setup=ai' as Href);
                  }}
                />
              </View>
            </ImportBanner>
          ) : null}

          {toMatch.length > 0 ? (
            <>
              <Text variant="heading" accessibilityRole="header">
                {waiting.length > 0 ? `Still to match: ${countWords(waiting.length, 'name')}` : 'Change a match'}
              </Text>
              {suggestions.length > 1 ? (
                <Button
                  label={`Accept ${suggestions.length} suggestions`}
                  variant="secondary"
                  disabled={busy}
                  loading={saving === 'many' && !bulk}
                  onPress={() => (unsure.length > 0 ? setConfirmAccept(true) : void acceptSuggestions())}
                />
              ) : null}
              {(tab === 'service' || tab === 'staff') && waiting.length > 1 && !addAllFirst ? (
                <Button label={`Add all ${waiting.length} as new`} variant="secondary" disabled={busy} onPress={openBulk} />
              ) : null}
              {toMatch.map((ref) => (
                <NameCard
                  key={ref.id}
                  nameRef={ref}
                  detail={detailOf(ref)}
                  suggested={ref.is_resolved || suggestedName(ref) !== null}
                  symbol={symbol}
                  busy={busy}
                  saving={saving === ref.id}
                  draft={creating?.refId === ref.id ? creating.draft : null}
                  onDraft={(draft) => setCreating({ refId: ref.id, draft })}
                  onToggleCreate={() => setCreating((c) => (c?.refId === ref.id ? null : { refId: ref.id, draft: defaultCreateDraft(ref, defaults[ref.id]) }))}
                  onMatch={() => setMatching(ref)}
                  onCreate={(draft) => void create(ref, draft)}
                  onFullForm={(draft) => openFullForm(ref, draft)}
                  onSkip={() => askSkip(ref)}
                  onKeep={() => close(ref.id)}
                />
              ))}
            </>
          ) : null}

          {tab === 'service' && check.applies ? (
            <>
              {matched ? (
                <>
                  {check.services.map((card) => (
                    <ServiceCheckCard
                      key={card.service_id}
                      card={card}
                      busy={busy}
                      saving={saving === card.service_id}
                      onLooksRight={() => void looksRight(card)}
                      onEdit={() => openForm({ kind: 'edit', serviceId: card.service_id })}
                      onOption={chooseOption}
                    />
                  ))}
                  <AddonCards
                    addons={check.addons}
                    services={services}
                    busy={busy}
                    onAnswer={(refId, answer) =>
                      map(refId, { resolved_entity_id: refById(refId)?.resolved_entity_id, resolved_entity_type: 'service_addon', ...answer })
                    }
                  />
                </>
              ) : null}
              <UnnamedCards
                rows={check.unnamed}
                chosen={(refId) => {
                  const ref = refById(refId);
                  return ref?.resolution_action === 'skip' ? 'skip' : (ref?.resolved_entity_id ?? null);
                }}
                services={services}
                calendars={catalog.calendars}
                busy={busy}
                onSave={(row, id) => map(row.reference_id, { resolved_entity_id: id, resolved_entity_type: ENTITY_TYPE[row.kind] })}
                onLeaveOut={(row) => {
                  const ref = refById(row.reference_id);
                  if (ref) askSkip(ref);
                }}
              />
            </>
          ) : null}

          {decided.length > 0 ? (
            <View testID="import-kept-matches">
              <CollapsibleCard title="Your matches" summary={String(decided.length)} animateLayout={false}>
                <View style={importStyles.stack}>
                  <Text variant="caption" tone="secondary">
                    These are kept if you go back a step and come here again.
                  </Text>
                  {decided.map((ref) => {
                    const line = keptMatchLine(ref, decidedName(ref));
                    return (
                      <View key={ref.id} style={styles.kept}>
                        <View style={[importStyles.tight, styles.flex]}>
                          <Text variant="bodyMedium">{ref.raw_value}</Text>
                          <Text variant="caption" color={line.skipped ? colors.warning : undefined} tone={line.skipped ? undefined : 'secondary'}>
                            {line.text}
                          </Text>
                        </View>
                        <Button
                          label="Change"
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          accessibilityLabel={`Change the choice for ${ref.raw_value}`}
                          onPress={() => {
                            // Stay on this tab: the name opens above, with its controls, and the match sheet with it.
                            setPickedTab(tab);
                            setReopened((prev) => new Set(prev).add(ref.id));
                            setMatching(ref);
                          }}
                        />
                      </View>
                    );
                  })}
                </View>
              </CollapsibleCard>
            </View>
          ) : null}

          {check.applies ? (
            <Text variant="caption" tone="secondary">
              {UNDO_NOTE}
            </Text>
          ) : null}
        </>
      ) : null}

      <Button label="Back" variant="secondary" onPress={() => router.replace(importStepRoute(sessionId, 'review'))} style={styles.start} />

      {matching ? (
        <MatchSheet
          key={matching.id}
          nameRef={matching}
          services={services}
          others={othersFor(matching.reference_type, catalog)}
          currency={venue?.currency}
          saving={saving === matching.id}
          onMatch={(choice) => match(matching, choice)}
          onClose={() => setMatching(null)}
        />
      ) : null}

      <ConfirmSheet
        visible={skipping !== null}
        title={skipping ? skipConfirmCopy(skipping).title : ''}
        message={skipping ? skipConfirmCopy(skipping).message : undefined}
        confirmLabel={skipping ? skipConfirmCopy(skipping).confirmLabel : undefined}
        cancelLabel="Keep them"
        destructive
        onConfirm={() => {
          if (skipping) void skip(skipping);
        }}
        onClose={() => setSkipping(null)}
      />

      <ConfirmSheet
        visible={confirmAccept}
        title="Check these first"
        message={`We are less sure about ${unsure.length === 1 ? 'this match' : 'these matches'}:\n${unsure
          .map((r) => `${r.raw_value} to ${suggestedName(r) ?? 'the suggestion'}`)
          .join('\n')}\nAccept all ${suggestions.length} suggestions anyway?`}
        confirmLabel="Accept all"
        cancelLabel="Check them first"
        onConfirm={() => void acceptSuggestions()}
        onClose={() => setConfirmAccept(false)}
      />

      <BulkCreateSheet
        visible={bulk !== null}
        type={bulk?.type ?? 'service'}
        rows={bulk?.rows ?? []}
        running={saving === 'many'}
        result={bulk?.result ?? null}
        currencySymbol={symbol}
        staffNoun="team member"
        onPatchRow={(id, patch) => setBulk((b) => b && { ...b, rows: b.rows.map((r) => (r.reference_id === id ? { ...r, ...patch } : r)) })}
        onToggleAll={(selected) => setBulk((b) => b && { ...b, rows: b.rows.map((r) => ({ ...r, selected })) })}
        onRun={() => void runBulk()}
        onClose={() => setBulk(null)}
      />
    </ImportStepFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  kept: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.md,
  },
});
