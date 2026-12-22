import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { SectionCard } from '@/components/ui/SectionCard';
import { Sheet } from '@/components/ui/Sheet';
import { InlineLoadError } from '@/components/ui/InlineLoadError';
import { Text } from '@/components/ui/Text';
import { SELECT_TEXT_ON_FOCUS_PROP, selectAllOnFocus } from '@/components/ui/selectAllOnFocus';
import { ApiError } from '@/lib/api/client';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import {
  COMPLIANCE_ENFORCEMENT_DESCRIPTIONS,
  COMPLIANCE_ENFORCEMENT_LABELS,
  COMPLIANCE_ENFORCEMENT_OPTIONS,
  COMPLIANCE_ONLINE_COLLECTION_DESCRIPTIONS,
  COMPLIANCE_ONLINE_COLLECTION_OPTIONS,
  useAddComplianceRequirement,
  useComplianceRequirements,
  useDeleteComplianceRequirement,
  useUpdateComplianceRequirement,
  useVenueWideComplianceRequirements,
  type ComplianceEnforcement,
  type ComplianceOnlineCollection,
  type ComplianceRequirementScope,
} from '@/lib/queries/useComplianceRequirements';
import { useComplianceTemplatesList } from '@/lib/queries/useComplianceTypeManage';
import { useToast } from '@/providers/ToastProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

import { CATEGORY_LABELS } from './complianceTypeLabels';

type Props = {
  /** The booked-service row id (the server resolves the polymorphic FK). Unused for `scope="venue"`. */
  serviceId?: string | null;
  /**
   * `service` (default) edits one service's requirements; `venue` edits the
   * "All bookings" row — the requirements every appointment booking must meet
   * (web 2026-09-01, plan §4). A service row for the same type wins over the
   * venue row at booking time.
   */
  scope?: ComplianceRequirementScope;
  /**
   * Names of the venue-wide types, shown read-only above a service's own list so
   * nobody adds the same form twice. Only meaningful for `scope="service"`.
   */
  venueWideTypeNames?: string[];
  /** Whether compliance is enabled for the venue — hides the whole card if not. */
  complianceEnabled: boolean;
  /**
   * Render without the SectionCard chrome — used when the editor already sits
   * inside a card (the per-service accordion in Compliance settings, mirroring
   * the web RequirementsPanel).
   */
  embedded?: boolean;
};

/** A type can be completed by clients online only when `client_online` is a capture method. */
function typeSupportsClientOnline(captureMethods: string[] | undefined): boolean {
  // Unknown (e.g. an archived type no longer in the active list) defaults to showing the
  // control; the booking flow and auto-send gate on the real capture methods regardless.
  return (captureMethods ?? ['client_online']).includes('client_online');
}

/** Clamp a lead-time value to the accepted range (0–8760 hours), blank → null. */
function parseLeadTime(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(8760, Math.round(n)));
}

/**
 * Per-service compliance requirements editor — the app port of the web
 * `ComplianceRequirementsEditor`. Lists a service's required compliance types and
 * lets an admin add one (POST /requirements), change its enforcement, lead time
 * (lock_period_hours) and online-collection mode (PATCH), and remove it (DELETE).
 * Rendered inside the service editor (admin-only, edit-mode) and in the
 * Compliance settings Service requirements panel (`embedded`); hidden entirely
 * when compliance is off for the venue.
 */
export function ComplianceRequirementsEditor({
  serviceId = null,
  scope = 'service',
  venueWideTypeNames,
  complianceEnabled,
  embedded,
}: Props) {
  const { colors } = useTheme();
  const toast = useToast();
  const isVenueScope = scope === 'venue';

  const serviceReqs = useComplianceRequirements(serviceId, complianceEnabled && !isVenueScope);
  const venueReqs = useVenueWideComplianceRequirements(complianceEnabled && isVenueScope);
  const reqs = isVenueScope ? venueReqs : serviceReqs;
  const typesList = useComplianceTemplatesList(false);
  const addReq = useAddComplianceRequirement();
  const updateReq = useUpdateComplianceRequirement();
  const deleteReq = useDeleteComplianceRequirement();

  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const requirements = reqs.data?.requirements ?? [];
  const allTypes = useMemo(
    () => (typesList.data?.types ?? []).filter((t) => t.is_active),
    [typesList.data],
  );
  const assignedTypeIds = new Set(requirements.map((r) => r.compliance_type_id));
  const availableTypes = allTypes.filter((t) => !assignedTypeIds.has(t.id));
  // capture_methods per type id, so we know whether a requirement can be collected online.
  const captureMethodsByType = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const t of typesList.data?.types ?? []) m.set(t.id, t.capture_methods ?? []);
    return m;
  }, [typesList.data]);

  if (!complianceEnabled) return null;

  function patchReq(
    id: string,
    patch: {
      enforcement?: ComplianceEnforcement;
      online_collection?: ComplianceOnlineCollection;
      lock_period_hours?: number | null;
    },
  ) {
    setBusyId(id);
    updateReq.mutate(
      { id, ...patch },
      {
        onSuccess: () => {
          setBusyId(null);
          hapticSuccess();
        },
        onError: (error) => {
          setBusyId(null);
          hapticWarning();
          toast.error(error instanceof ApiError ? error.message : 'Could not update requirement.');
        },
      },
    );
  }

  function remove(id: string) {
    setBusyId(id);
    deleteReq.mutate(id, {
      onSuccess: () => {
        setBusyId(null);
        hapticSuccess();
        toast.success('Requirement removed.');
      },
      onError: (error) => {
        setBusyId(null);
        hapticWarning();
        toast.error(error instanceof ApiError ? error.message : 'Could not remove requirement.');
      },
    });
  }

  const addButton =
    allTypes.length > 0 ? (
      <Button
        label="Add"
        variant="secondary"
        size="sm"
        disabled={availableTypes.length === 0}
        onPress={() => setAdding(true)}
      />
    ) : undefined;

  // Venue-wide rows apply on top of a service's own; listed here read-only so
  // nobody adds the same form twice. Managed on the pinned "All bookings" row.
  const venueWideNote =
    !isVenueScope && venueWideTypeNames && venueWideTypeNames.length > 0 ? (
      <Text variant="caption" tone="muted">
        Also required for all bookings: {venueWideTypeNames.join(', ')}. Manage those under
        Compliance settings, Requirements, All bookings.
      </Text>
    ) : null;

  const body = (
    <>
      {venueWideNote}
      {reqs.isError || (typesList.isError && !typesList.data) ? (
          <InlineLoadError
            message={reqs.error instanceof ApiError ? reqs.error.message : undefined}
            onRetry={() => {
              void reqs.refetch();
              void typesList.refetch();
            }}
          />
        ) : allTypes.length === 0 && !typesList.isLoading ? (
          <Text variant="bodySmall" tone="secondary">
            No forms set up yet. Create one first in Compliance settings, Forms.
          </Text>
        ) : requirements.length === 0 ? (
          <Text variant="bodySmall" tone="secondary">
            {isVenueScope
              ? 'Nothing is required of every booking yet. Add a record every appointment must have, such as an intake form or a general consent.'
              : 'This service has no compliance requirements. Add one to warn or block bookings without a valid record.'}
          </Text>
        ) : (
          <View style={styles.list}>
            {requirements.map((r) => {
              const supportsOnline = typeSupportsClientOnline(
                captureMethodsByType.get(r.compliance_type_id),
              );
              const blocksOnline = r.enforcement === 'block_online' || r.enforcement === 'block_all';
              return (
                <View
                  key={r.id}
                  style={[styles.req, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <View style={styles.reqHeader}>
                    <View style={styles.reqText}>
                      <Text variant="bodyMedium" numberOfLines={1}>
                        {r.compliance_type_name}
                      </Text>
                      <View style={styles.badgeRow}>
                        <Badge
                          label={
                            CATEGORY_LABELS[r.compliance_type_category] ?? r.compliance_type_category
                          }
                          tone="neutral"
                        />
                        {/* An archived form is no longer asked for; the row stays so Restore brings it back. */}
                        {!r.compliance_type_is_active ? (
                          <Badge label="Archived, not asked for" tone="warning" />
                        ) : null}
                      </View>
                    </View>
                    <Button
                      label="Remove"
                      variant="ghost"
                      size="sm"
                      customColors={{ background: 'transparent', text: colors.danger }}
                      loading={busyId === r.id && deleteReq.isPending}
                      onPress={() => remove(r.id)}
                    />
                  </View>

                  <Text variant="caption" tone="muted">
                    When unmet
                  </Text>
                  <View style={styles.chipWrap}>
                    {COMPLIANCE_ENFORCEMENT_OPTIONS.map((o) => (
                      <Chip
                        key={o.value}
                        label={o.label}
                        selected={r.enforcement === o.value}
                        onPress={() => {
                          if (r.enforcement !== o.value) patchReq(r.id, { enforcement: o.value });
                        }}
                      />
                    ))}
                  </View>
                  {COMPLIANCE_ENFORCEMENT_DESCRIPTIONS[r.enforcement] ? (
                    <Text variant="caption" tone="muted">
                      {COMPLIANCE_ENFORCEMENT_DESCRIPTIONS[r.enforcement]}
                    </Text>
                  ) : null}

                  {/* Lead time (lock_period_hours) */}
                  <View style={styles.subField}>
                    <Text variant="caption" tone="muted">
                      Lead time (hours before the appointment)
                    </Text>
                    <LeadTimeField
                      value={r.lock_period_hours}
                      disabled={busyId === r.id}
                      onCommit={(next) => patchReq(r.id, { lock_period_hours: next })}
                    />
                    <Text variant="caption" tone="muted">
                      Require the record at least this many hours before the visit (for example 48 for
                      a patch test). Leave blank for no lead time.
                    </Text>
                  </View>

                  {/* Online collection mode */}
                  {supportsOnline ? (
                    <View style={styles.subField}>
                      <Text variant="caption" tone="muted">
                        Online booking
                      </Text>
                      <View style={styles.chipWrap}>
                        {COMPLIANCE_ONLINE_COLLECTION_OPTIONS.map((o) => (
                          <Chip
                            key={o.value}
                            label={o.label}
                            selected={r.online_collection === o.value}
                            onPress={() => {
                              if (r.online_collection !== o.value) {
                                patchReq(r.id, { online_collection: o.value });
                              }
                            }}
                          />
                        ))}
                      </View>
                      {COMPLIANCE_ONLINE_COLLECTION_DESCRIPTIONS[r.online_collection] ? (
                        <Text variant="caption" tone="muted">
                          {COMPLIANCE_ONLINE_COLLECTION_DESCRIPTIONS[r.online_collection]}
                        </Text>
                      ) : null}
                      {blocksOnline && r.online_collection === 'none' ? (
                        <Text variant="caption" color={colors.warning}>
                          This blocks online booking but is not offered online, so clients cannot
                          complete it themselves. Choose how it is collected online above, or add a
                          message on the form for when online booking is blocked.
                        </Text>
                      ) : null}
                      {blocksOnline &&
                      r.online_collection !== 'none' &&
                      r.compliance_type_client_form_can_meet === false ? (
                        <Text
                          variant="caption"
                          color={colors.warning}
                          testID="compliance-team-records-result">
                          Only your team can record a result for this, so a form the client fills in
                          online can never let them book. The booking page asks them to contact you
                          instead. Add a message on the form for when online booking is blocked to
                          tell them how to arrange it.
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <Text variant="caption" tone="muted">
                      Your team completes this in person. It is not shown to clients online.
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        )}
    </>
  );

  const sheet = (
    <AddRequirementSheet
      visible={adding}
      onClose={() => setAdding(false)}
      availableTypes={availableTypes}
      scope={scope}
      submitting={addReq.isPending}
      onAdd={(input) => {
        if (!isVenueScope && !serviceId) return;
        addReq.mutate(
          {
            scope,
            ...(isVenueScope ? {} : { service_id: serviceId ?? undefined }),
            compliance_type_id: input.typeId,
            enforcement: input.enforcement,
            lock_period_hours: input.lockPeriodHours,
            online_collection: input.onlineCollection,
          },
          {
            onSuccess: () => {
              hapticSuccess();
              toast.success('Requirement added.');
              setAdding(false);
            },
            onError: (error) => {
              hapticWarning();
              toast.error(
                error instanceof ApiError ? error.message : 'Could not add requirement.',
              );
            },
          },
        );
      }}
    />
  );

  if (embedded) {
    return (
      <View style={styles.body}>
        {addButton ? <View style={styles.embeddedActions}>{addButton}</View> : null}
        {body}
        {sheet}
      </View>
    );
  }

  return (
    <SectionCard>
      <SectionCard.Header
        eyebrow="Compliance"
        title="Compliance requirements"
        description={
          isVenueScope
            ? 'Records every appointment booking needs. Missing or expired records warn or block at booking time.'
            : 'Records this service needs before a booking. Missing or expired records warn or block at booking time.'
        }
        right={addButton}
      />
      <SectionCard.Body style={styles.body}>{body}</SectionCard.Body>
      {sheet}
    </SectionCard>
  );
}

/**
 * Numeric lead-time input that keeps a local draft and commits (clamped) on blur,
 * skipping no-ops. Reseeds from the persisted value after a successful patch.
 */
function LeadTimeField({
  value,
  disabled,
  onCommit,
}: {
  value: number | null;
  disabled: boolean;
  onCommit: (next: number | null) => void;
}) {
  const { colors } = useTheme();
  const [text, setText] = useState(value == null ? '' : String(value));
  const [seed, setSeed] = useState(value);
  const inputRef = useRef<TextInput>(null);
  // Render-time reseed when the persisted value changes (after a patch resolves).
  if (value !== seed) {
    setText(value == null ? '' : String(value));
    setSeed(value);
  }

  function commit() {
    const next = parseLeadTime(text);
    // Reflect the clamped value back into the field.
    setText(next == null ? '' : String(next));
    if (next !== (value ?? null)) onCommit(next);
  }

  return (
    <TextInput
      ref={inputRef}
      value={text}
      onChangeText={setText}
      onFocus={() => selectAllOnFocus(inputRef.current, text)}
      onBlur={commit}
      editable={!disabled}
      keyboardType="number-pad"
      selectTextOnFocus={SELECT_TEXT_ON_FOCUS_PROP}
      placeholder="None"
      placeholderTextColor={colors.textMuted}
      accessibilityLabel="Lead time in hours before the appointment"
      style={[
        styles.leadInput,
        { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    />
  );
}

type AvailableType = { id: string; name: string; capture_methods?: string[] };

function AddRequirementSheet({
  visible,
  onClose,
  availableTypes,
  scope,
  submitting,
  onAdd,
}: {
  visible: boolean;
  onClose: () => void;
  availableTypes: AvailableType[];
  scope: ComplianceRequirementScope;
  submitting: boolean;
  onAdd: (input: {
    typeId: string;
    enforcement: ComplianceEnforcement;
    lockPeriodHours: number | null;
    onlineCollection: ComplianceOnlineCollection;
  }) => void;
}) {
  const { colors } = useTheme();
  const [typeId, setTypeId] = useState<string | null>(null);
  const [enforcement, setEnforcement] = useState<ComplianceEnforcement>('warn_staff');
  const [onlineCollection, setOnlineCollection] =
    useState<ComplianceOnlineCollection>('confirmation_link');
  const [leadTime, setLeadTime] = useState('');
  const leadTimeRef = useRef<TextInput>(null);

  // Reset the picker each time the sheet opens (render-time guard).
  const [wasVisible, setWasVisible] = useState(false);
  if (visible && !wasVisible) {
    setTypeId(null);
    setEnforcement('warn_staff');
    setOnlineCollection('confirmation_link');
    setLeadTime('');
    setWasVisible(true);
  }
  if (!visible && wasVisible) setWasVisible(false);

  const selectedType = availableTypes.find((t) => t.id === typeId);
  const supportsOnline = Boolean(selectedType) && typeSupportsClientOnline(selectedType?.capture_methods);

  // `fill` + a flex:1 ScrollView: a content-sized Sheet cannot scroll, so once
  // a type is chosen and the online-collection block appears the form grows past
  // the sheet and the Add button sits off the bottom of the screen. The action
  // row stays pinned under the scroller (see sheet-scroll-contract.test.ts).
  return (
    <Sheet visible={visible} onClose={onClose} fill maxHeight="92%">
      <View style={styles.sheetRoot}>
        <ScrollView
          style={styles.flex1}
          contentContainerStyle={styles.sheetBody}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
        <Text variant="subheading">Add compliance requirement</Text>
        <Text variant="bodySmall" tone="secondary">
          {scope === 'venue'
            ? 'Require a compliance record for every appointment booking.'
            : 'Require a compliance record for this service.'}
        </Text>

        <Text variant="label" tone="secondary">
          Form
        </Text>
        <View style={styles.chipWrap}>
          {availableTypes.map((t) => (
            <Chip
              key={t.id}
              label={t.name}
              selected={typeId === t.id}
              onPress={() => setTypeId(typeId === t.id ? null : t.id)}
            />
          ))}
        </View>

        <Text variant="label" tone="secondary">
          When unmet
        </Text>
        <View style={styles.chipWrap}>
          {COMPLIANCE_ENFORCEMENT_OPTIONS.map((o) => (
            <Chip
              key={o.value}
              label={o.label}
              selected={enforcement === o.value}
              onPress={() => setEnforcement(o.value)}
            />
          ))}
        </View>
        {COMPLIANCE_ENFORCEMENT_DESCRIPTIONS[enforcement] ? (
          <Text variant="caption" tone="muted">
            {COMPLIANCE_ENFORCEMENT_DESCRIPTIONS[enforcement]}
          </Text>
        ) : null}

        <Text variant="label" tone="secondary">
          Lead time (hours before the appointment)
        </Text>
        <TextInput
          ref={leadTimeRef}
          value={leadTime}
          onChangeText={setLeadTime}
          onFocus={() => selectAllOnFocus(leadTimeRef.current, leadTime)}
          keyboardType="number-pad"
          selectTextOnFocus={SELECT_TEXT_ON_FOCUS_PROP}
          placeholder="None"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Lead time in hours before the appointment"
          style={[
            styles.leadInput,
            { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        />
        <Text variant="caption" tone="muted">
          Require the record on file at least this many hours before the visit, for example 48 for a
          patch test. Leave blank for no lead time.
        </Text>

        {supportsOnline ? (
          <>
            <Text variant="label" tone="secondary">
              Online booking
            </Text>
            <View style={styles.chipWrap}>
              {COMPLIANCE_ONLINE_COLLECTION_OPTIONS.map((o) => (
                <Chip
                  key={o.value}
                  label={o.label}
                  selected={onlineCollection === o.value}
                  onPress={() => setOnlineCollection(o.value)}
                />
              ))}
            </View>
            {COMPLIANCE_ONLINE_COLLECTION_DESCRIPTIONS[onlineCollection] ? (
              <Text variant="caption" tone="muted">
                {COMPLIANCE_ONLINE_COLLECTION_DESCRIPTIONS[onlineCollection]}
              </Text>
            ) : null}
          </>
        ) : null}
        </ScrollView>

        <View style={styles.sheetActions}>
          <Button label="Cancel" variant="secondary" style={styles.flex1} onPress={onClose} />
          <Button
            label={COMPLIANCE_ENFORCEMENT_LABELS[enforcement] ? 'Add requirement' : 'Add'}
            style={styles.flex1}
            loading={submitting}
            disabled={!typeId}
            onPress={() => {
              if (!typeId) return;
              onAdd({
                typeId,
                enforcement,
                lockPeriodHours: parseLeadTime(leadTime),
                onlineCollection: supportsOnline ? onlineCollection : 'none',
              });
            }}
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.md,
  },
  embeddedActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  list: {
    gap: spacing.md,
  },
  req: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  reqHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  reqText: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  subField: {
    gap: spacing.xs,
  },
  leadInput: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    fontSize: 16,
    minHeight: 44,
    alignSelf: 'flex-start',
    minWidth: 120,
  },
  sheetRoot: {
    flex: 1,
    // Fill mode drops the horizontal padding the content-sized Sheet supplies.
    paddingHorizontal: spacing.lg,
  },
  sheetBody: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  sheetActions: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  flex1: {
    flex: 1,
  },
});
