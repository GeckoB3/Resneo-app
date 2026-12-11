import { useState } from 'react';

import { ImportBanner } from '@/components/import/ImportParts';
import { Text } from '@/components/ui/Text';
import { importErrorMessage, useImportApi } from '@/lib/import/api';
import { REMINDERS_OFF_BODY, remindersOffTitle, remindersOnLine } from '@/lib/import/what-next-copy';

/**
 * Turn on reminders from the imports list (web `HubRemindersBanner`; review B8, E4), for the
 * latest finished import whose upcoming appointments still have reminders off.
 */
export function HubRemindersBanner({ sessionId, count, importedOn }: { sessionId: string; count: number; importedOn: string | null }) {
  const api = useImportApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  async function turnOn() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.turnOnReminders(sessionId);
      setDone(r.turned_on ?? 0);
    } catch (e) {
      setError(importErrorMessage(e, 'Reminders were not turned on. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (done !== null) return <ImportBanner tone="success">{remindersOnLine(done)}</ImportBanner>;
  const when = importedOn ? new Date(importedOn).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null;
  return (
    <ImportBanner
      tone="warning"
      title={`${remindersOffTitle(count)}${when ? ` from your import on ${when}` : ''}`}
      action={{ label: busy ? 'Turning on…' : 'Turn on reminders', loading: busy, onPress: () => void turnOn() }}>
      <Text variant="bodySmall">{REMINDERS_OFF_BODY}</Text>
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : null}
    </ImportBanner>
  );
}
