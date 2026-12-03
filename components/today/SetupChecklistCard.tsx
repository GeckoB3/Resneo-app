import { useRouter, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ShareBookingLinkSheet } from '@/components/today/ShareBookingLinkSheet';
import {
  deriveSetupProgress,
  isOptionalSetupStepKey,
  readSnoozedStepKeys,
  readVenueSlug,
  stepKind,
  type SetupStep,
} from '@/components/today/setup-checklist-steps';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { hapticTap } from '@/lib/haptics';
import { useSetupChecklistClicks } from '@/lib/queries/useClickedSetupSteps';
import {
  useDismissSetupChecklist,
  useRestoreSetupChecklist,
  useSetupStatus,
  useSnoozeSetupStep,
} from '@/lib/queries/useSetupStatus';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { publicBookingUrl } from '@/lib/share/share-booking-link';
import { useWebDashboardLink } from '@/lib/sites/useWebDashboardLink';
import { billingLockOf } from '@/lib/billing/venue-billing-lock';
import { useVenueContext } from '@/providers/VenueProvider';
import { minTouchTarget, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Onboarding-aware setup checklist, mirroring the web `dashboard/SetupChecklist` (FR-6b, FR-7,
 * FR-15, review 2 Dec 2026): the rows in impact order, the most important one pinned as "Next step",
 * a progress figure that counts only the required rows, "Share your booking link" with its share
 * sheet, and suggestion taps kept on the server.
 *
 * Before onboarding is complete the card is the first-run surface, with a stronger heading. It can
 * be dismissed at any time, as on the web (Phase 2 web, `SetupChecklist.tsx`), except while the
 * bill locks the business's changes, when the server would refuse it (web ACC-F6).
 */
export function SetupChecklistCard() {
  const { colors } = useTheme();
  const router = useRouter();
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  // keepPreviousData on the underlying query keeps this stable across token
  // re-keys (see staff-gate-stack-remount); enabled only for admins.
  const setupQuery = useSetupStatus(isAdmin);
  const dismiss = useDismissSetupChecklist();
  const restore = useRestoreSetupChecklist();
  const snooze = useSnoozeSetupStep();
  const { venue } = useVenueContext();
  const venueId = venue?.id ?? null;
  const siteLink = useWebDashboardLink();
  const status = setupQuery.data;
  // Suggestion taps: the server's record, or this device's on an older web.
  const clicks = useSetupChecklistClicks(status, venueId);
  // Web parity: the X confirms first, so one stray tap can't permanently hide
  // the checklist. A Sheet, not Alert.alert (a no-op on react-native-web).
  const [confirmingDismiss, setConfirmingDismiss] = useState(false);
  // Snoozes tapped in this session, applied on top of what the server returned
  // (web parity). Without this the row would sit there until the invalidated
  // dashboard query comes back, which reads as "Not now" having done nothing.
  const [pendingSnoozes, setPendingSnoozes] = useState<readonly string[]>([]);
  // The share sheet, and whether the link went out from it in this session.
  const [sharing, setSharing] = useState(false);
  const [sharedHere, setSharedHere] = useState(false);

  /** The server's status, with a link shared from the sheet in this session counted at once. */
  const effectiveStatus = useMemo(
    () =>
      status && sharedHere && status.booking_link_shared === false
        ? { ...status, booking_link_shared: true }
        : status,
    [status, sharedHere],
  );

  if (!isAdmin || !effectiveStatus) return null;

  const onboardingComplete = effectiveStatus.onboarding_completed;
  // Not while the bill locks the business's changes: the server would refuse it (web ACC-F6).
  const canDismiss = billingLockOf(venue).lock === null;
  const snoozedSteps = new Set([...readSnoozedStepKeys(effectiveStatus), ...pendingSnoozes]);
  const progress = deriveSetupProgress(effectiveStatus, clicks.clicked, snoozedSteps);
  const slug = readVenueSlug(effectiveStatus);
  const businessName = effectiveStatus.venue_name ?? venue?.name ?? null;

  const shareSheet = slug ? (
    <ShareBookingLinkSheet
      visible={sharing}
      onClose={() => setSharing(false)}
      url={publicBookingUrl(slug)}
      slug={slug}
      businessName={businessName}
      onShared={() => setSharedHere(true)}
    />
  ) : null;

  // Honour the dismissal, before onboarding is finished too (web parity).
  if (effectiveStatus.setup_checklist_dismissed) {
    // A dismissed checklist with steps still outstanding can be brought back
    // (web QA A-5, 2026-09-23: DELETE /api/venue/setup-checklist-dismiss).
    if (progress.allComplete) return null;
    return (
      <View style={styles.restoreRow}>
        {restore.isError ? (
          <Text variant="caption" tone="danger" style={styles.restoreError}>
            We could not bring the checklist back. Please try again.
          </Text>
        ) : null}
        <Button
          label="Show setup checklist"
          variant="ghost"
          size="sm"
          loading={restore.isPending}
          onPress={() => {
            hapticTap();
            restore.mutate();
          }}
        />
      </View>
    );
  }

  // Sharing can finish the last row; the sheet stays open until it is closed.
  if (progress.allComplete) return sharing ? shareSheet : null;

  const { nextStep, listedSteps, completedCount, totalCount, progressPct, essentialsDone } = progress;

  /**
   * Open a step. Suggestions record the tap first; the share row opens the share sheet; a step
   * whose page lives on the web (the public booking page) opens in the browser.
   */
  const openStep = (step: SetupStep) => {
    hapticTap();
    if (step.completeOnClick) clicks.markClicked(step.key);
    if (step.share) {
      setSharing(true);
      return;
    }
    if (step.webPath) {
      const base = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');
      // A dashboard path names this venue (`?site=`, web roles plan §6.2b).
      void Linking.openURL(`${base}${siteLink(step.webPath)}`);
      return;
    }
    if (step.route) router.push(step.route as Href);
  };

  /**
   * "Not now" on an optional step. Hides the row immediately and persists in the
   * background; the key is re-checked here because the server rejects anything
   * that is not genuinely optional.
   */
  const snoozeStep = (step: SetupStep) => {
    if (!isOptionalSetupStepKey(step.key)) return;
    hapticTap();
    setPendingSnoozes((prev) => (prev.includes(step.key) ? prev : [...prev, step.key]));
    snooze.mutate(step.key);
  };

  const heading = onboardingComplete
    ? `What's next · ${completedCount}/${totalCount}`
    : `Get your business ready · ${completedCount}/${totalCount}`;
  const subheading = essentialsDone
    ? 'The essentials are done. Everything left here is optional.'
    : 'Start with the next step. Steps marked Optional can wait.';

  const optionalPill = (step: SetupStep) =>
    stepKind(step) !== 'required' ? <Badge label="Optional" tone="neutral" /> : null;

  return (
    <Card>
      <View style={styles.checklistHeader}>
        <View style={styles.checklistHeaderText}>
          <Text variant="label">{heading}</Text>
          <Text variant="caption" tone="muted" style={styles.checklistSubheading}>
            {subheading}
          </Text>
        </View>
        <View style={styles.checklistHeaderRight}>
          <View style={[styles.progressPill, { backgroundColor: colors.brandSubtle }]}>
            <Text variant="caption" color={colors.brand} style={styles.progressPillText}>
              {progressPct}%
            </Text>
          </View>
          {canDismiss ? (
            <Pressable
              onPress={() => {
                hapticTap();
                setConfirmingDismiss(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Dismiss setup checklist"
              hitSlop={12}
              style={styles.dismissHit}>
              <SymbolView
                name={{ ios: 'xmark', android: 'close', web: 'close' }}
                tintColor={colors.textMuted}
                size={16}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Progress bar: required rows only. */}
      <View
        style={[styles.progressTrack, { backgroundColor: colors.surfaceSunken }]}
        accessibilityRole="progressbar"
        accessibilityLabel="Essential setup steps done"
        accessibilityValue={{ min: 0, max: totalCount, now: completedCount }}>
        <View
          style={[
            styles.progressFill,
            { width: `${progressPct}%` as `${number}%`, backgroundColor: colors.brand },
          ]}
        />
      </View>

      {nextStep ? (
        // FR-6b: the one most important thing to do now, pinned above the rest.
        <View
          testID="setup-next-step"
          style={[styles.nextStep, { borderColor: colors.accent, backgroundColor: colors.brandSubtle }]}>
          <Text variant="caption" color={colors.brand} style={styles.nextStepEyebrow}>
            Next step
          </Text>
          <View style={styles.nextStepTitle}>
            <Text variant="bodyMedium">{nextStep.label}</Text>
            {optionalPill(nextStep)}
          </View>
          <Text variant="caption" tone="secondary">
            {nextStep.description}
          </Text>
          <View style={styles.nextStepActions}>
            <Button label={nextStep.actionLabel} size="sm" onPress={() => openStep(nextStep)} />
            {nextStep.optional ? (
              <Button label="Not now" variant="ghost" size="sm" onPress={() => snoozeStep(nextStep)} />
            ) : null}
          </View>
        </View>
      ) : null}

      {listedSteps.length > 0 ? (
        <View style={styles.checklist}>
          {listedSteps.map((step) => (
            <View key={step.key}>
              <Pressable
                onPress={() => openStep(step)}
                accessibilityRole="button"
                accessibilityLabel={step.label}
                style={({ pressed }) => [
                  styles.checklistRow,
                  styles.checklistRowTappable,
                  pressed && { opacity: 0.6 },
                ]}>
                <Text variant="bodySmall" color={colors.textMuted}>
                  ○
                </Text>
                <View style={styles.checklistRowText}>
                  <View style={styles.rowTitle}>
                    <Text variant="bodySmall" tone="secondary" numberOfLines={1} style={styles.shrink}>
                      {step.label}
                    </Text>
                    {optionalPill(step)}
                  </View>
                  <Text variant="caption" tone="muted" numberOfLines={2}>
                    {step.description}
                  </Text>
                </View>
                <SymbolView
                  name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                  tintColor={colors.textMuted}
                  size={14}
                />
              </Pressable>
              {/* "Not now" for the steps a venue may never do (payments, a test
                  booking). A sibling of the row rather than a child, so the two
                  touch targets never overlap. */}
              {step.optional ? (
                <View style={styles.snoozeRow}>
                  <Button label="Not now" variant="ghost" size="sm" onPress={() => snoozeStep(step)} />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {shareSheet}

      {/* Confirm before dismissing (web parity: the X opens a dialog). */}
      <Sheet visible={confirmingDismiss} onClose={() => setConfirmingDismiss(false)}>
        <View style={styles.dismissConfirm}>
          <View style={styles.dismissConfirmText}>
            <Text variant="title">Dismiss the setup steps?</Text>
            <Text variant="bodySmall" tone="muted">
              This hides the What&apos;s next checklist from your dashboard.
            </Text>
            <Text variant="bodySmall" tone="muted">
              Anything you have not set up yet is still available from the More tab whenever you
              are ready. To see the checklist again, tap &ldquo;Show setup checklist&rdquo; on Today.
            </Text>
          </View>
          <Button
            label="Dismiss setup steps"
            variant="danger"
            fullWidth
            loading={dismiss.isPending}
            onPress={() => {
              setConfirmingDismiss(false);
              dismiss.mutate();
            }}
          />
          <Button
            label="Keep showing"
            variant="secondary"
            fullWidth
            onPress={() => setConfirmingDismiss(false)}
          />
        </View>
      </Sheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  checklistHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  checklistHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  checklistSubheading: {
    marginTop: 2,
  },
  checklistHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  progressPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  progressPillText: {
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
  },
  dismissHit: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissConfirm: {
    gap: spacing.md,
  },
  dismissConfirmText: {
    gap: spacing.xs,
  },
  // A dismissed checklist's "Show setup checklist" link, right-aligned as on the web.
  restoreRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  restoreError: {
    flexShrink: 1,
  },
  progressTrack: {
    height: 6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginTop: spacing.md,
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  nextStep: {
    marginTop: spacing.md,
    borderWidth: 2,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  nextStepEyebrow: {
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  nextStepTitle: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  nextStepActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  checklist: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  checklistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  checklistRowTappable: {
    minHeight: minTouchTarget,
  },
  checklistRowText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  rowTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  shrink: {
    flexShrink: 1,
  },
  snoozeRow: {
    flexDirection: 'row',
    // Sits under its row, aligned right so it reads as secondary to the step
    // itself rather than competing with it.
    justifyContent: 'flex-end',
  },
});
