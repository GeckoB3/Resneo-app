import { View } from 'react-native';

import { importStyles } from '@/components/import/ImportParts';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import {
  EXPORT_GUIDE_APPOINTMENT_STEPS,
  EXPORT_GUIDE_CLIENT_STEPS,
  EXPORT_GUIDE_INTRO,
  EXPORT_GUIDE_NOTES,
  EXPORT_GUIDE_TITLE,
} from '@/lib/import/export-guide-copy';
import { openWebDashboard } from '@/lib/web/openWebDashboard';

/** The web help article on importing. */
export const IMPORT_HELP_PATH = '/help/appointments/data-import';

/**
 * Where to find your export (import review U8), the same steps as the web's `ExportGuide`. Names
 * no other booking system (owner decision 2026-12-11).
 */
export function ExportGuide() {
  return (
    <Card padded testID="import-export-guide">
      <View style={importStyles.stack}>
        <Text variant="label" accessibilityRole="header">
          {EXPORT_GUIDE_TITLE}
        </Text>
        <Text variant="bodySmall" tone="secondary">
          {EXPORT_GUIDE_INTRO}
        </Text>
        <GuideSteps title="Your client list" steps={EXPORT_GUIDE_CLIENT_STEPS} />
        <GuideSteps title="Your appointments" steps={EXPORT_GUIDE_APPOINTMENT_STEPS} />
        {EXPORT_GUIDE_NOTES.map((n) => (
          <Text key={n} variant="bodySmall" tone="secondary">
            {n}
          </Text>
        ))}
        <Button
          label="Read the full guide to importing"
          variant="ghost"
          size="sm"
          onPress={() => void openWebDashboard(IMPORT_HELP_PATH)}
        />
      </View>
    </Card>
  );
}

function GuideSteps({ title, steps }: { title: string; steps: readonly string[] }) {
  return (
    <View style={importStyles.tight}>
      <Text variant="bodyMedium">{title}</Text>
      {steps.map((s, i) => (
        <Text key={s} variant="bodySmall">{`${i + 1}. ${s}`}</Text>
      ))}
    </View>
  );
}
