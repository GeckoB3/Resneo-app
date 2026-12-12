import { useState } from 'react';
import { View } from 'react-native';

import { ImportBanner, OptionPickerSheet, SelectField, importStyles } from '@/components/import/ImportParts';
import { Text } from '@/components/ui/Text';
import { canonicalValuesForTarget, statusChoiceWords, VALUE_MAP_TARGETS, type ValueMapEntry } from '@/lib/import/value-map';

/**
 * Every value of a status column beside what the import reads it as (the web Review step's
 * `ValueMapPanel`; review A2). A change is saved as it is made by the parent, which owns the rows.
 */
export function ValueMapPanel({
  target,
  rows,
  onChangeRow,
}: {
  target: string;
  rows: ValueMapEntry[];
  onChangeRow: (idx: number, to: string) => void;
}) {
  const label = VALUE_MAP_TARGETS[target]?.label ?? 'Value';
  const choices = canonicalValuesForTarget(target);
  const [picking, setPicking] = useState<number | null>(null);

  return (
    <ImportBanner tone="info" title="How we read each value">
      <Text variant="caption" tone="secondary">
        Change any that look wrong.
      </Text>
      {rows.map((row, idx) => (
        <View key={row.from} style={importStyles.tight}>
          <Text variant="bodySmall">{row.from}</Text>
          <SelectField
            value={choices.includes(row.to) ? statusChoiceWords(row.to) : null}
            placeholder="Choose"
            accessibilityLabel={`${label} for "${row.from}"`}
            onPress={() => setPicking(idx)}
          />
        </View>
      ))}
      <OptionPickerSheet
        visible={picking !== null}
        title={label}
        options={choices.map((c) => ({ value: c, label: statusChoiceWords(c) }))}
        selected={picking !== null ? rows[picking]?.to : null}
        onPick={(value) => {
          if (picking !== null && value) onChangeRow(picking, value);
          setPicking(null);
        }}
        onClose={() => setPicking(null)}
      />
    </ImportBanner>
  );
}
