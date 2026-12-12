import { useState } from 'react';
import { View } from 'react-native';

import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { importErrorMessage, useImportApi } from '@/lib/import/api';

/**
 * One question about a whole group of rows, answered once and saved straight away on the import
 * (web `SettingChoice`): past appointments with no outcome (review B7, E3), and appointments that
 * changed in the old system (review B6).
 */
export function SettingChoiceCard<V extends string>({
  sessionId,
  setting,
  initial,
  title,
  body,
  legend,
  options,
}: {
  sessionId: string;
  setting: string;
  initial: V;
  title: string;
  body: string;
  legend: string;
  options: readonly { value: V; label: string }[];
}) {
  const api = useImportApi();
  const [choice, setChoice] = useState<V>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(next: V) {
    if (next === choice || saving) return;
    const before = choice;
    setChoice(next);
    setSaving(true);
    setError(null);
    try {
      await api.patchSettings(sessionId, { [setting]: next });
    } catch (e) {
      setChoice(before);
      setError(importErrorMessage(e, 'Your choice was not saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card padded testID={`import-choice-${setting}`}>
      <View style={importStyles.stack}>
        <Text variant="label" accessibilityRole="header">
          {title}
        </Text>
        <Text variant="bodySmall" tone="secondary">
          {body}
        </Text>
        <Text variant="bodySmall">{legend}</Text>
        <View style={importStyles.row} accessibilityRole="radiogroup" accessibilityLabel={legend}>
          {options.map((o) => (
            <Chip key={o.value} label={o.label} selected={choice === o.value} disabled={saving} onPress={() => void pick(o.value)} />
          ))}
        </View>
        {error ? <ImportBanner tone="danger">{error}</ImportBanner> : null}
      </View>
    </Card>
  );
}
