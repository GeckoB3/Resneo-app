import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { OptionPickerSheet, SelectField, importStyles } from '@/components/import/ImportParts';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { NO_NAME, OPTIONS_NOTE, OPTIONS_TITLE, checkedLine, countWords } from '@/lib/import/services-step-copy';
import type { CheckFlag, CheckLine, ServiceCheckCardData } from '@/lib/import/types';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * One ResNeo service beside what the file says about it (web `ServiceCheckCard`). A checked one
 * folds down to a line. Every word about the service is the server's.
 */
export function ServiceCheckCard({
  card,
  busy,
  saving,
  onLooksRight,
  onEdit,
  onOption,
  onOffer,
}: {
  card: ServiceCheckCardData;
  busy: boolean;
  saving: boolean;
  onLooksRight: () => void;
  onEdit: () => void;
  onOption: (referenceId: string, optionId: string) => void;
  /** Offers it on the calendars the file books for it. */
  onOffer: (calendarIds: string[]) => void;
}) {
  const [shown, setShown] = useState(false);
  const [picking, setPicking] = useState<ServiceCheckCardData['names'][number] | null>(null);
  const head = (
    <View style={importStyles.between}>
      <View style={[styles.flex, importStyles.tight]}>
        <Text variant="heading" accessibilityRole="header">
          {card.name}
        </Text>
        {card.checked && !shown ? (
          <Text variant="bodySmall" tone="secondary">
            {checkedLine(card)}
          </Text>
        ) : null}
      </View>
      <Badge label={card.checked ? 'Checked' : 'To check'} tone={card.checked ? 'success' : 'warning'} />
    </View>
  );

  if (card.checked && !shown) {
    return (
      <Card padded testID={`service-check-${card.service_id}`}>
        <View style={importStyles.stack}>
          {head}
          <Button
            label="Show"
            size="sm"
            variant="secondary"
            accessibilityLabel={`Show ${card.name}`}
            onPress={() => setShown(true)}
            style={styles.start}
          />
        </View>
      </Card>
    );
  }

  return (
    <Card padded testID={`service-check-${card.service_id}`}>
      <View style={importStyles.stack}>
        {head}
        <Lines title="In ResNeo" rows={card.setup} />
        <Lines title="In your file" rows={card.file} />
        {card.options.length > 0 && card.names.length > 0 ? (
          <View style={importStyles.stack}>
            <View style={importStyles.tight}>
              <Text variant="label">{OPTIONS_TITLE}</Text>
              <Text variant="bodySmall" tone="secondary">
                {OPTIONS_NOTE}
              </Text>
            </View>
            {card.names.map((n) => {
              const label = `${n.name || NO_NAME.service}, ${countWords(n.count, 'appointment')}`;
              return (
                <SelectField
                  key={n.reference_id}
                  label={label}
                  accessibilityLabel={`Option for ${label}`}
                  value={card.options.find((o) => o.id === n.option_id)?.name ?? null}
                  placeholder="Choose an option"
                  disabled={busy}
                  onPress={() => setPicking(n)}
                />
              );
            })}
          </View>
        ) : null}
        {card.flags.map((f) => (
          <Flag key={f.code + f.text} flag={f} />
        ))}
        <View style={styles.actions}>
          {card.checked ? (
            <Button label="Hide" variant="secondary" accessibilityLabel={`Hide ${card.name}`} onPress={() => setShown(false)} style={styles.flex} />
          ) : (
            <Button
              label="Looks right"
              accessibilityLabel={`${card.name} looks right`}
              disabled={busy || !card.can_check}
              loading={saving}
              onPress={() => {
                setShown(false);
                onLooksRight();
              }}
              style={styles.flex}
            />
          )}
          <Button
            label="Edit service"
            variant="secondary"
            accessibilityLabel={`Edit ${card.name}`}
            disabled={busy}
            onPress={onEdit}
            style={styles.flex}
          />
        </View>
        {card.offer_on && !card.checked ? (
          <Button
            label={card.offer_on.label}
            variant="secondary"
            accessibilityLabel={`${card.offer_on.label}: ${card.name}`}
            disabled={busy}
            onPress={() => onOffer(card.offer_on!.calendar_ids)}
          />
        ) : null}
      </View>
      <OptionPickerSheet
        visible={picking !== null}
        title={OPTIONS_TITLE}
        subtitle={picking ? `${picking.name || NO_NAME.service}, ${countWords(picking.count, 'appointment')}` : null}
        options={card.options.map((o) => ({ value: o.id, label: o.name }))}
        selected={picking?.option_id ?? null}
        onPick={(value) => {
          if (picking && value && value !== picking.option_id) onOption(picking.reference_id, value);
          setPicking(null);
        }}
        onClose={() => setPicking(null)}
      />
    </Card>
  );
}

function Lines({ title, rows }: { title: string; rows: CheckLine[] }) {
  const { colors } = useTheme();
  return (
    <View style={importStyles.tight}>
      <Text variant="label" color={colors.brand}>
        {title}
      </Text>
      {rows.map((r) => (
        <View key={r.label} style={styles.line} accessible accessibilityLabel={`${r.label}: ${r.value}`}>
          <Text variant="bodySmall" tone="secondary" style={styles.lineLabel}>
            {r.label}
          </Text>
          <Text variant="bodySmall" style={styles.flex}>
            {r.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const MARK: Record<CheckFlag['tone'], string> = { action: '?', warning: '!', info: 'i' };

function Flag({ flag }: { flag: CheckFlag }) {
  const { colors } = useTheme();
  const colour = flag.tone === 'warning' ? colors.warning : flag.tone === 'action' ? colors.brand : colors.textSecondary;
  return (
    <View style={styles.line}>
      <View style={[styles.mark, { borderColor: colour }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text variant="caption" color={colour} style={styles.markText} maxFontSizeMultiplier={1}>
          {MARK[flag.tone]}
        </Text>
      </View>
      {/* The mark carries the tone: orange words on white are hard to read. */}
      <Text variant="bodySmall" color={flag.tone === 'action' ? colour : undefined} tone={flag.tone === 'info' ? 'secondary' : undefined} style={styles.flex}>
        {flag.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  line: { flexDirection: 'row', gap: spacing.sm },
  lineLabel: { width: 104 },
  mark: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  markText: { fontSize: 11, lineHeight: 14 },
});
