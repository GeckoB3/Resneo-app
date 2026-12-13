import { ScrollView, StyleSheet, View } from 'react-native';

import { CalendarChips } from '@/components/import/CalendarChips';
import { ImportBanner, TickRow } from '@/components/import/ImportParts';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import type { BulkRow } from '@/lib/import/references';
import { addButtonWords, addonOfWords, CALENDAR_LIMIT_HELP, canAdd, developmentWords, extrasWords, servicesMade, STAFF_FIRST_NOTE } from '@/lib/import/services-step-copy';
import type { CatalogEntity } from '@/lib/import/types';
import { spacing } from '@/theme/index';

/** `label`: "Added 12 services and 2 add-ons", when everything went in. */
export type BulkResult = { created: number; errors: { reference_id: string; error: string; code?: string }[]; label?: string };

/**
 * Create every unmatched service or team member in one go (the web's `BulkCreatePanel`): each
 * row can be renamed, given a length and price (services), or unticked. After a run, only the
 * rows that failed stay, each with its reason, so they can be fixed and tried again.
 */
export function BulkCreateSheet({
  visible,
  type,
  rows,
  running,
  result,
  currencySymbol,
  staffNoun,
  calendars,
  staffToMatch,
  onPatchRow,
  onPatchSet,
  extras,
  addExtras,
  onAddExtras,
  onToggleAll,
  onRun,
  onClose,
}: {
  visible: boolean;
  type: 'service' | 'staff';
  rows: BulkRow[];
  running: boolean;
  result: BulkResult | null;
  currencySymbol: string;
  staffNoun: string;
  calendars: CatalogEntity[];
  staffToMatch: boolean;
  onPatchRow: (refId: string, patch: Partial<BulkRow>) => void;
  /** The same change to every name of a set. */
  onPatchSet: (set: string, patch: Partial<BulkRow>) => void;
  /** Services on the uploaded list that nothing books. */
  extras?: { name: string }[];
  addExtras?: boolean;
  onAddExtras?: (add: boolean) => void;
  onToggleAll: (selected: boolean) => void;
  onRun: () => void;
  onClose: () => void;
}) {
  const isService = type === 'service';
  const noun = isService ? 'service' : staffNoun;
  const nounPlural = isService ? 'services' : `${staffNoun}s`;
  // A set added as options is one service.
  const addCount = isService ? servicesMade(rows) + rows.filter((r) => canAdd(r) && r.asAddon).length : rows.filter(canAdd).length;
  const addWords = isService ? addButtonWords(rows, addExtras ? (extras?.length ?? 0) : 0) : `Add ${addCount} ${addCount === 1 ? noun : nounPlural}`;
  const ticked = rows.filter((r) => r.selected).length;
  // Every one refused for the same reason: no calendar left on the plan. Trying again cannot help.
  const planFull = result !== null && result.errors.length > 0 && result.errors.every((e) => e.code === 'PLAN_CALENDAR_LIMIT');
  const allSelected = rows.length > 0 && rows.every((r) => r.selected);
  const succeeded = Boolean(result && result.errors.length === 0);
  const close = () => {
    if (!running) onClose();
  };

  return (
    <Sheet visible={visible} onClose={close} fill maxHeight="92%" keyboardAvoidance="overlay">
      <View style={styles.header}>
        <Text variant="heading">{isService ? 'Add your services' : `Add your ${nounPlural}`}</Text>
        {!succeeded ? (
          <Text variant="bodySmall" tone="muted">
            {isService
              ? 'We filled in the length, price and who offers each one from your file. Change anything, untick any you do not want, then add them all.'
              : `Check the ${nounPlural} found in your bookings. Untick anyone you do not want, then add them all.`}
          </Text>
        ) : null}
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {succeeded && result ? (
          <ImportBanner tone="success" title={result.label ?? `Added ${result.created} ${result.created === 1 ? noun : nounPlural}`}>
            They are matched to the appointments in your file.
          </ImportBanner>
        ) : (
          <>
            <TickRow
              label={`Select all (${ticked} of ${rows.length} selected)`}
              checked={allSelected}
              onChange={onToggleAll}
            />
            {isService && staffToMatch && calendars.length > 0 ? <ImportBanner tone="info">{STAFF_FIRST_NOTE}</ImportBanner> : null}
            {result && result.errors.length > 0 ? (
              <ImportBanner tone="warning">
                {planFull
                  ? [result.created > 0 ? `Added ${result.created}.` : '', result.errors[0]!.error, CALENDAR_LIMIT_HELP].filter(Boolean).join(' ')
                  : `Added ${result.created} of ${result.created + result.errors.length}. ${result.errors.length} could not be added. Fix the ${nounPlural} below and try again.`}
              </ImportBanner>
            ) : null}
            {rows.map((row, i) => {
              const rowError = planFull ? undefined : result?.errors.find((e) => e.reference_id === row.reference_id)?.error;
              const set = isService ? row.set : null;
              const grouped = set !== null && row.asOptions;
              const last = !grouped || rows[i + 1]?.set !== set;
              return (
                <View key={row.reference_id} style={[styles.row, !row.selected && styles.dim]}>
                  {set !== null && rows[i - 1]?.set !== set ? (
                    <>
                      <TickRow
                        label={`Add these ${rows.filter((r) => r.set === set).length} as options of one service`}
                        checked={row.asOptions}
                        onChange={(asOptions) => onPatchSet(set, { asOptions })}
                      />
                      {row.asOptions ? <Input label="Service name" value={row.service} onChangeText={(service) => onPatchSet(set, { service })} /> : null}
                    </>
                  ) : null}
                  <TickRow
                    label={(grouped ? row.option : row.name) || 'No name'}
                    checked={row.selected}
                    onChange={(selected) => onPatchRow(row.reference_id, { selected })}
                  />
                  {row.looksLike ? (
                    <Text variant="bodySmall" tone="secondary">
                      {`Looks like ${row.looksLike}, which you have. Tick it only if it is different.`}
                    </Text>
                  ) : null}
                  <Input
                    label={grouped ? 'Option' : 'Name'}
                    value={grouped ? row.option : row.name}
                    onChangeText={(text) => onPatchRow(row.reference_id, grouped ? { option: text } : { name: text })}
                  />
                  {isService ? (
                    <View style={styles.pair}>
                      <Input
                        label="Length (minutes)"
                        value={row.duration}
                        keyboardType="number-pad"
                        placeholder="60"
                        containerStyle={styles.flex}
                        onChangeText={(duration) => onPatchRow(row.reference_id, { duration })}
                      />
                      <Input
                        label={`Price (${currencySymbol})`}
                        value={row.price}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        containerStyle={styles.flex}
                        onChangeText={(price) => onPatchRow(row.reference_id, { price })}
                      />
                    </View>
                  ) : null}
                  {isService && row.addonOf && row.addonOf.length > 0 ? (
                    <TickRow label={addonOfWords(row.addonOf)} checked={Boolean(row.asAddon)} onChange={(asAddon) => onPatchRow(row.reference_id, { asAddon })} />
                  ) : null}
                  {isService && !row.asAddon && ((row.category && !grouped) || developmentWords(row.processing, Number.parseInt(row.duration, 10) || 0)) ? (
                    <Text variant="caption" tone="secondary">
                      {[row.category && !grouped ? `In ${row.category}.` : null, developmentWords(row.processing, Number.parseInt(row.duration, 10) || 0)].filter(Boolean).join(' ')}
                    </Text>
                  ) : null}
                  {isService && !row.asAddon && last && (row.selected || grouped) ? (
                    <CalendarChips
                      calendars={calendars}
                      chosen={row.calendarIds}
                      staffToMatch={false}
                      onChange={(calendarIds) => (grouped ? onPatchSet(set!, { calendarIds }) : onPatchRow(row.reference_id, { calendarIds }))}
                    />
                  ) : null}
                  {rowError ? (
                    <Text variant="caption" tone="danger">
                      {rowError}
                    </Text>
                  ) : null}
                </View>
              );
            })}
            {isService && extras && extras.length > 0 && onAddExtras ? (
              <TickRow label={extrasWords(extras.map((e) => e.name))} checked={Boolean(addExtras)} onChange={onAddExtras} />
            ) : null}
          </>
        )}
      </ScrollView>
      <View style={styles.footer}>
        {succeeded ? (
          <Button label="Done" onPress={onClose} fullWidth />
        ) : (
          <>
            <Button label="Cancel" variant="secondary" onPress={close} disabled={running} style={styles.flex} />
            <Button
              label={running ? 'Adding…' : addWords}
              loading={running}
              disabled={running || (addCount === 0 && !(addExtras && extras?.length))}
              onPress={onRun}
              style={styles.flex}
            />
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.xs },
  scroll: { flex: 1 },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
  row: { gap: spacing.sm, paddingBottom: spacing.md },
  dim: { opacity: 0.55 },
  pair: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
});
