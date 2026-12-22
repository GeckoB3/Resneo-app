import { type Href, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ImportBanner, importStyles } from '@/components/import/ImportParts';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { importErrorMessage, useImportApi } from '@/lib/import/api';
import { useSetupStatus } from '@/lib/queries/useSetupStatus';
import {
  REMINDERS_OFF_BODY,
  remindersOffTitle,
  remindersOnLine,
  FILES_DELETED_NOTE,
  undoUntilLabel,
  whatNextSteps,
  type WhatNextStep,
} from '@/lib/import/what-next-copy';

const APP_ROUTES: Record<NonNullable<WhatNextStep['appTarget']>, Href> = {
  diary: '/' as Href,
  services: '/manage/services' as Href,
  booking_page: '/manage/booking-page' as Href,
  collective: '/collective-area' as Href,
};

/**
 * Under "Your import is finished" (web `FinishedNextSteps`): Turn on reminders (review B8, E4),
 * What next (U9) and how long Undo lasts.
 */
export function FinishedNextSteps({ sessionId, undoUntil }: { sessionId: string; undoUntil: string | null }) {
  const api = useImportApi();
  const router = useRouter();
  const [remindersOff, setRemindersOff] = useState<number | null>(null);
  const [turnedOn, setTurnedOn] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A member of a live collective checks the shared page rather than setting up its own.
  const collectivePage = useSetupStatus().data?.collective_page ?? null;

  // Read once, when the screen opens: whether Undo is still open is not a live clock.
  const [openedAt] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const r = await Promise.resolve().then(() => api.remindersOff(sessionId));
        if (live) setRemindersOff(r?.upcoming_off ?? 0);
      } catch {
        // No banner when the count cannot be read; reminders stay as they are.
      }
    })();
    return () => {
      live = false;
    };
  }, [api, sessionId]);

  async function turnOn() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.turnOnReminders(sessionId);
      setTurnedOn(r.turned_on ?? 0);
      setRemindersOff(0);
    } catch (e) {
      setError(importErrorMessage(e, 'Reminders were not turned on. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const undoOpen = undoUntil && new Date(undoUntil).getTime() > openedAt;

  return (
    <View style={importStyles.stack}>
      {remindersOff !== null && remindersOff > 0 ? (
        <ImportBanner tone="warning" title={remindersOffTitle(remindersOff)}>
          <Text variant="bodySmall">{REMINDERS_OFF_BODY}</Text>
          <Button label={busy ? 'Turning on…' : 'Turn on reminders'} loading={busy} disabled={busy} onPress={() => void turnOn()} fullWidth />
          {error ? (
            <Text variant="caption" tone="danger">
              {error}
            </Text>
          ) : null}
        </ImportBanner>
      ) : null}
      {turnedOn !== null ? <ImportBanner tone="success">{remindersOnLine(turnedOn)}</ImportBanner> : null}

      <View style={importStyles.tight}>
        <Text variant="label" accessibilityRole="header">
          What next
        </Text>
        {whatNextSteps(collectivePage).map((step, i) =>
          step.link && step.appTarget ? (
            <Pressable
              key={step.rest}
              accessibilityRole="link"
              onPress={() => router.push(APP_ROUTES[step.appTarget!])}
              style={styles.link}>
              <Text variant="bodySmall" tone="brand">{`${i + 1}. ${step.link}`}</Text>
            </Pressable>
          ) : (
            <Text key={step.rest} variant="bodySmall">{`${i + 1}. ${step.link ?? ''}${step.rest}`}</Text>
          ),
        )}
      </View>

      {undoOpen ? (
        <Text variant="caption" tone="secondary">
          {`Changed your mind? You can undo this import from your imports until ${undoUntilLabel(undoUntil)}. ${FILES_DELETED_NOTE}`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 44, justifyContent: 'center' },
});
