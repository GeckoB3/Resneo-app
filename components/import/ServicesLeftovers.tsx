import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { OptionPickerSheet, SelectField, importStyles } from '@/components/import/ImportParts';
import { ChoiceRow } from '@/components/linked/setup/ChoiceRow';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { ORPHAN_BOOK, ORPHAN_LEAVE_OUT, orphanQuestion } from '@/lib/import/services-step-copy';
import type { AddonCheck, CatalogEntity, UnnamedCheck } from '@/lib/import/types';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** Names that are add-ons: which rows joined an appointment, and what becomes of the rest (web `AddonsSection`). */
export function AddonCards({
  addons,
  services,
  busy,
  onAnswer,
}: {
  addons: AddonCheck[];
  services: CatalogEntity[];
  busy: boolean;
  onAnswer: (referenceId: string, answer: { orphan_action: 'book' | 'leave_out'; orphan_service_id: string | null }) => void;
}) {
  return (
    <>
      {addons.map((a) => (
        // Answered: the saved answer is where it starts again.
        <AddonCard key={`${a.reference_id}-${a.orphan_action}-${a.orphan_service_id}`} addon={a} services={services} busy={busy} onAnswer={(x) => onAnswer(a.reference_id, x)} />
      ))}
    </>
  );
}

function AddonCard({
  addon,
  services,
  busy,
  onAnswer,
}: {
  addon: AddonCheck;
  services: CatalogEntity[];
  busy: boolean;
  onAnswer: (answer: { orphan_action: 'book' | 'leave_out'; orphan_service_id: string | null }) => void;
}) {
  const [pick, setPick] = useState(addon.orphan_action);
  const [picking, setPicking] = useState(false);
  return (
    <Card padded testID={`addon-${addon.reference_id}`}>
      <View style={importStyles.stack}>
        <View style={importStyles.tight}>
          <Text variant="caption" tone="secondary">
            Add-on
          </Text>
          <Text variant="heading" accessibilityRole="header">
            {addon.name}
          </Text>
          <Text variant="bodySmall" tone="secondary">
            {addon.text}
          </Text>
        </View>
        {addon.alone > 0 ? (
          <View style={importStyles.tight} accessibilityRole="radiogroup" accessibilityLabel={orphanQuestion(addon.name)}>
            <Text variant="label">{orphanQuestion(addon.name)}</Text>
            <ChoiceRow title={ORPHAN_BOOK} selected={pick === 'book'} disabled={busy} onPress={() => setPick('book')} />
            {pick === 'book' ? (
              <View style={styles.indent}>
                <SelectField
                  label="Service to book it as"
                  value={services.find((s) => s.id === addon.orphan_service_id)?.name ?? null}
                  placeholder="Choose a service"
                  disabled={busy}
                  onPress={() => setPicking(true)}
                />
              </View>
            ) : null}
            <ChoiceRow
              title={ORPHAN_LEAVE_OUT}
              selected={pick === 'leave_out'}
              disabled={busy}
              onPress={() => {
                setPick('leave_out');
                if (addon.orphan_action !== 'leave_out') onAnswer({ orphan_action: 'leave_out', orphan_service_id: null });
              }}
            />
          </View>
        ) : null}
      </View>
      <OptionPickerSheet
        visible={picking}
        title="Service to book it as"
        options={services.map((s) => ({ value: s.id, label: s.name }))}
        selected={addon.orphan_service_id}
        onPick={(id) => {
          setPicking(false);
          if (id) onAnswer({ orphan_action: 'book', orphan_service_id: id });
        }}
        onClose={() => setPicking(false)}
      />
    </Card>
  );
}

/** Rows that name no service, or nobody (web `UnnamedSection`). */
export function UnnamedCards({
  rows,
  chosen,
  services,
  calendars,
  busy,
  onSave,
  onLeaveOut,
}: {
  rows: UnnamedCheck[];
  /** What each was answered with: an id, 'skip', or null. */
  chosen: (referenceId: string) => string | null;
  services: CatalogEntity[];
  calendars: CatalogEntity[];
  busy: boolean;
  onSave: (row: UnnamedCheck, id: string) => void;
  onLeaveOut: (row: UnnamedCheck) => void;
}) {
  const { colors } = useTheme();
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState<UnnamedCheck | null>(null);
  const optionsOf = (row: UnnamedCheck) => (row.kind === 'service' ? services : calendars);
  const labelOf = (row: UnnamedCheck) => (row.kind === 'service' ? 'Book them as' : 'Book them with');
  const savedOf = (row: UnnamedCheck) => {
    const now = chosen(row.reference_id);
    return now && now !== 'skip' ? now : '';
  };
  const valueOf = (row: UnnamedCheck) => picks[row.reference_id] ?? savedOf(row);
  return (
    <>
      {rows.map((row) => {
        const value = valueOf(row);
        const leftOut = chosen(row.reference_id) === 'skip';
        return (
          <Card padded key={row.reference_id} testID={`unnamed-${row.reference_id}`}>
            <View style={importStyles.stack}>
              <View style={importStyles.tight}>
                <Text variant="bodyMedium">{row.text}</Text>
                {leftOut ? (
                  <Text variant="bodySmall" color={colors.warning}>
                    They are left out of the import.
                  </Text>
                ) : null}
              </View>
              <SelectField
                label={labelOf(row)}
                value={optionsOf(row).find((o) => o.id === value)?.name ?? null}
                placeholder={row.kind === 'service' ? 'Choose a service' : 'Choose a calendar'}
                disabled={busy}
                onPress={() => setPicking(row)}
              />
              <View style={styles.pair}>
                <Button label="Save" disabled={busy || !value || value === savedOf(row)} onPress={() => onSave(row, value)} style={styles.flex} />
                <Button
                  label="Leave them out"
                  variant="secondary"
                  disabled={busy || leftOut}
                  onPress={() => {
                    setPicks((prev) => ({ ...prev, [row.reference_id]: '' }));
                    onLeaveOut(row);
                  }}
                  style={styles.flex}
                />
              </View>
            </View>
          </Card>
        );
      })}
      <OptionPickerSheet
        visible={picking !== null}
        title={picking ? labelOf(picking) : ''}
        subtitle={picking?.text}
        options={(picking ? optionsOf(picking) : []).map((o) => ({ value: o.id, label: o.name }))}
        selected={picking ? valueOf(picking) : null}
        onPick={(id) => {
          if (picking && id) setPicks((prev) => ({ ...prev, [picking.reference_id]: id }));
          setPicking(null);
        }}
        onClose={() => setPicking(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pair: { flexDirection: 'row', gap: spacing.sm },
  indent: { paddingLeft: spacing.xl },
});
