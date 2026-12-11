import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { importErrorMessage, useImportApi } from '@/lib/import/api';
import type { DateOrder, ReadPreview } from '@/lib/import/types';
import { useTheme } from '@/theme/useTheme';

const ORDERS: readonly (readonly [DateOrder, string])[] = [
  ['dd/MM/yyyy', 'Day first'],
  ['MM/dd/yyyy', 'Month first'],
];

/**
 * "How we read your file" (import review 14.1), the app's copy of the web `ReadPreviewPanel`:
 * sample rows as the file writes them and as they come into ResNeo, with the day or month first
 * choice when the dates need it.
 */
export function ReadPreviewCard({ sessionId }: { sessionId: string }) {
  const api = useImportApi();
  const { colors } = useTheme();
  const [preview, setPreview] = useState<ReadPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [example, setExample] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    try {
      setPreview(await api.readPreview(sessionId));
      setError(null);
    } catch (e) {
      setError(importErrorMessage(e, 'We could not show how we read your file.'));
    }
  }, [api, sessionId]);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const p = await api.readPreview(sessionId);
        if (live) setPreview(p);
      } catch (e) {
        if (live) setError(importErrorMessage(e, 'We could not show how we read your file.'));
      }
    })();
    return () => {
      live = false;
    };
  }, [api, sessionId]);

  async function chooseOrder(order: DateOrder) {
    if (saving || preview?.date_order === order) return;
    setSaving(true);
    try {
      await api.patchSettings(sessionId, { ambiguous_date_format: order });
      await load();
    } catch (e) {
      setError(importErrorMessage(e, 'Your choice was not saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  if (error) return <ImportBanner tone="danger">{error}</ImportBanner>;
  if (!preview || preview.files.length === 0) return null;

  return (
    <View style={importStyles.stack} testID="import-read-preview">
      <View style={importStyles.tight}>
        <Text variant="label" accessibilityRole="header">
          How we read your file
        </Text>
        <Text variant="bodySmall" tone="secondary">
          A few rows as your file writes them and as they will come into ResNeo. Check the dates and times above all.
        </Text>
      </View>

      {preview.date_order_matters ? (
        <ImportBanner tone="warning">
          <Text variant="bodySmall">
            {preview.date_order
              ? 'Your dates are written in numbers. Check they read as you expect, or switch the order.'
              : 'Some dates, like 05/03/2026, could be 5 March or 3 May. Which comes first in your file?'}
          </Text>
          <View style={importStyles.row} accessibilityRole="radiogroup" accessibilityLabel="Day or month first">
            {ORDERS.map(([order, label]) => (
              <Chip
                key={order}
                label={label}
                selected={(preview.date_order ?? 'dd/MM/yyyy') === order}
                disabled={saving}
                onPress={() => void chooseOrder(order)}
              />
            ))}
          </View>
        </ImportBanner>
      ) : null}

      {preview.files.map((file) => {
        const index = Math.min(example[file.file_id] ?? 0, file.rows.length - 1);
        const row = file.rows[index];
        if (!row) return null;
        return (
          <Card key={file.file_id} padded>
            <View style={importStyles.stack}>
              <View style={importStyles.between}>
                <Text variant="bodyMedium">{file.filename}</Text>
                {file.rows.length > 1 ? (
                  <Text variant="caption" tone="muted">{`Example ${index + 1} of ${file.rows.length}`}</Text>
                ) : null}
              </View>
              {row.items.map((item) => (
                <View key={`${item.column}-${item.field}`} style={importStyles.tight}>
                  <Text variant="caption" tone="muted">
                    {item.column}
                  </Text>
                  <Text variant="bodySmall" tone="secondary">
                    {item.raw}
                  </Text>
                  <Text variant="bodyMedium" color={item.read ? undefined : colors.warning}>
                    {item.read ?? item.note ?? ''}
                  </Text>
                </View>
              ))}
              {file.rows.length > 1 ? (
                <Button
                  label="Next example"
                  variant="secondary"
                  size="sm"
                  onPress={() => setExample((e) => ({ ...e, [file.file_id]: (index + 1) % file.rows.length }))}
                />
              ) : null}
            </View>
          </Card>
        );
      })}
    </View>
  );
}
