import { useState } from 'react';
import { View } from 'react-native';

import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { importErrorMessage, useImportApi } from '@/lib/import/api';

type Choice = 'completed' | 'booked';

/**
 * "N past appointments have no outcome" (web `PastOutcomeChoice`; review B7, E3): Completed, so
 * they count as visits (the default), or Booked, as the file says.
 */
export function PastOutcomeCard({ sessionId, count, initial }: { sessionId: string; count: number; initial: Choice }) {
  const api = useImportApi();
  const [choice, setChoice] = useState<Choice>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(next: Choice) {
    if (next === choice || saving) return;
    const before = choice;
    setChoice(next);
    setSaving(true);
    setError(null);
    try {
      await api.patchSettings(sessionId, { past_not_started_outcome: next });
    } catch (e) {
      setChoice(before);
      setError(importErrorMessage(e, 'Your choice was not saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  const one = count === 1;
  return (
    <Card padded testID="import-past-outcome">
      <View style={importStyles.stack}>
        <Text variant="label" accessibilityRole="header">
          {`${count.toLocaleString('en-GB')} past ${one ? 'appointment has' : 'appointments have'} no outcome`}
        </Text>
        <Text variant="bodySmall" tone="secondary">
          {`Your file marks ${one ? 'it' : 'them'} as booked, or says nothing, though the date has passed. Import ${one ? 'it' : 'them'} as:`}
        </Text>
        <View style={importStyles.row} accessibilityRole="radiogroup">
          <Chip
            label={one ? 'Completed, counts as a visit' : 'Completed, count as visits'}
            selected={choice === 'completed'}
            disabled={saving}
            onPress={() => void pick('completed')}
          />
          <Chip label="Booked, as your file says" selected={choice === 'booked'} disabled={saving} onPress={() => void pick('booked')} />
        </View>
        {error ? <ImportBanner tone="danger">{error}</ImportBanner> : null}
      </View>
    </Card>
  );
}
