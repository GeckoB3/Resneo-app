import { Stack, useRouter, type Href } from 'expo-router';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useImportApi } from '@/lib/import/api';
import { readyToLeaveImportStep } from '@/lib/import/leave-guard';
import { IMPORT_HUB_ROUTE, IMPORT_STEPS, importStepRoute, type ImportStepKey } from '@/lib/import/session-status';
import { IMPORT_STEPS_LOCKED_NOTE, importStepStates } from '@/lib/import/step-states';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * The page every import screen sits in: the header, the admin check the web's import layout
 * makes, and (on a step) the web's step bar: "Step 2 of 6, Map", a chip per step, and
 * Back to imports.
 */
export function ImportStepFrame({
  title,
  sessionId,
  step,
  footer,
  children,
}: {
  title: string;
  sessionId?: string;
  step?: ImportStepKey;
  /** A bar that stays at the foot of the screen. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { venue, isLoading } = useVenueContext();
  const [pinned, setPinned] = useState<ReactNode>(null);
  const header = <Stack.Screen options={{ headerShown: true, title }} />;

  if (!venue && isLoading) {
    return (
      <Screen>
        {header}
        <LoadingState />
      </Screen>
    );
  }
  if (venue?.current_user_role !== 'admin') {
    return (
      <Screen>
        {header}
        <EmptyState
          title="Only an admin can import data"
          message="Importing clients and bookings from another system is kept to admins, as it adds and changes records across your business. Ask an admin to run it, or to make you one."
        />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboardAvoiding contentContainerStyle={styles.content} footer={footer ?? pinned}>
      {header}
      {sessionId && step ? <ImportStepBar sessionId={sessionId} step={step} /> : null}
      <PinnedFooter.Provider value={setPinned}>{children}</PinnedFooter.Provider>
    </Screen>
  );
}

const PinnedFooter = createContext<(node: ReactNode) => void>(() => undefined);

/** Back, Continue and whether changes are saved, kept at the foot of a step with a long list above them. */
export function ImportStepFooter({ note, onBack, onContinue, continueLabel, loading, disabled }: FooterProps) {
  const pin = useContext(PinnedFooter);
  // Drawn by the frame, outside the scrolling part. The frame's children keep their identity, so
  // handing it a new bar does not draw this step again.
  useLayoutEffect(() => {
    pin(<FooterBar {...{ note, onBack, onContinue, continueLabel, loading, disabled }} />);
  });
  useLayoutEffect(() => () => pin(null), [pin]);
  return null;
}

type FooterProps = { note: string; onBack: () => void; onContinue: () => void; continueLabel?: string; loading: boolean; disabled: boolean };

function FooterBar({ note, onBack, onContinue, continueLabel = 'Continue', loading, disabled }: FooterProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { backgroundColor: colors.surfaceRaised, borderTopColor: colors.border, paddingBottom: spacing.md + insets.bottom }]}>
      <Button label="Back" variant="secondary" disabled={loading} onPress={onBack} />
      <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite" style={styles.footerNote}>
        {note}
      </Text>
      <Button label={continueLabel} loading={loading} disabled={loading || disabled} onPress={onContinue} />
    </View>
  );
}

/** "Step 2 of 6, Map", a chip per step, and Back to imports. */
export function ImportStepBar({ sessionId, step }: { sessionId: string; step: ImportStepKey }) {
  const router = useRouter();
  const api = useImportApi();
  const index = IMPORT_STEPS.findIndex((s) => s.key === step);
  const current = IMPORT_STEPS[index];
  // Whether the import has started: its earlier steps are then read only (web review A6, B1).
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => api.progress(sessionId))
      .then((p) => {
        if (live) setLocked(p?.locked === true);
      })
      .catch(() => {
        // The bar stays as it was; the server still refuses changes to a started import.
      });
    return () => {
      live = false;
    };
  }, [api, sessionId, step]);
  const states = importStepStates(step, locked);
  const bar = useRef<ScrollView>(null);
  /** Saves what the step has not saved yet, then goes (leave-guard.ts). The step says so if it cannot. */
  const leave = (href: Href) => {
    void readyToLeaveImportStep().then((ready) => {
      if (ready) router.replace(href);
    });
  };
  return (
    <View style={styles.bar} accessibilityLabel="Data import steps">
      <View style={styles.barTop}>
        <Button label="Back to imports" variant="ghost" size="sm" onPress={() => leave(IMPORT_HUB_ROUTE)} />
        <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
          {`Step ${index + 1} of ${IMPORT_STEPS.length}: ${current?.label ?? ''}`}
        </Text>
      </View>
      <ScrollView ref={bar} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {IMPORT_STEPS.map((s, i) => (
          <View
            key={s.key}
            // The step you are on is brought into view: the later ones start off the edge of a phone.
            onLayout={s.key === step ? (e) => bar.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - spacing.xl), animated: false }) : undefined}>
          <Chip
            label={`${states[s.key] === 'done' ? '✓' : states[s.key] === 'locked' ? '🔒' : `${i + 1}.`} ${s.label}`}
            selected={s.key === step}
            onPress={() => {
              if (s.key !== step) leave(importStepRoute(sessionId, s.key));
            }}
          />
          </View>
        ))}
      </ScrollView>
      {locked && step !== 'importing' ? (
        <Text variant="caption" tone="secondary">
          {IMPORT_STEPS_LOCKED_NOTE}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.md,
  },
  footerNote: { flex: 1, textAlign: 'right' },
  content: { gap: spacing.base, paddingBottom: spacing['3xl'] },
  bar: { gap: spacing.sm },
  barTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
  chips: { gap: spacing.sm, paddingVertical: spacing.xxs },
});
