import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ComplianceServiceRequirementsPanel } from '@/components/compliance/ComplianceServiceRequirementsPanel';
import { ComplianceTemplatesPanel } from '@/components/compliance/ComplianceTemplatesPanel';
import { useJustSaved, useLeaveGuard } from '@/components/ui/DiscardGuard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { SectionCard } from '@/components/ui/SectionCard';
import { Segmented } from '@/components/ui/Segmented';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import { StickySaveBar } from '@/components/ui/StickySaveBar';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { queryKeys } from '@/lib/queries/keys';
import { useFeatureFlags, useUpdateFeatureFlags } from '@/lib/queries/useVenueSettings';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import { DEFAULT_COMPLIANCE_CONFIG, type ComplianceConfig } from '@/types/venue';

type LinkChannel = ComplianceConfig['default_form_link_channel'];

/**
 * The three panels of the web Settings → Compliance section, in web order. The first is labelled
 * Forms; its value stays `templates` so an existing `?tab=templates` link still opens it.
 */
type SettingsTab = 'templates' | 'requirements' | 'general';

const TAB_OPTIONS: { value: SettingsTab; label: string }[] = [
  { value: 'templates', label: 'Forms' },
  { value: 'requirements', label: 'Requirements' },
  { value: 'general', label: 'General' },
];

const LINK_CHANNEL_OPTIONS: { value: LinkChannel; label: string }[] = [
  { value: 'email', label: 'Email' },
  { value: 'sms', label: 'SMS' },
];

function isSettingsTab(value: string | undefined): value is SettingsTab {
  return value === 'templates' || value === 'requirements' || value === 'general';
}

/** Clamp a parsed numeric input to a range; empty/invalid falls back to `fallback`. */
function clampInt(text: string, min: number, max: number, fallback: number): number {
  const n = Number(text.trim());
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/**
 * Compliance settings — the app port of the web `ComplianceSettingsSection`
 * (Settings → Compliance): three panels behind a segmented control, in web
 * order. **Forms** lists/creates/duplicates the venue's forms (incl. the
 * starter library), **Requirements** maps forms onto services per-service
 * (enforcement, lead time, online collection), and **General** edits the
 * venue-level defaults stored on `feature_flags.compliance` plus the enable
 * toggle, saved together via
 * `useUpdateFeatureFlags({ compliance_records_enabled, compliance })`. Admin-only.
 *
 * General offers what the web General panel offers and nothing the server ignores (2026-11-07):
 * the link channel, reminder cadence and link expiry. The stored `lock_period_hours` is read by no
 * server code (a new requirement's lead time comes from the request, never this default), so its
 * control was removed; a save sends its stored value back unchanged. `default_capture_method` and
 * `incomplete_behaviour` were retired from the config (WEAK-16, WEAK-17); the server drops them.
 */
export default function ComplianceSettingsScreen() {
  const toast = useToast();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  const params = useLocalSearchParams<{ tab?: string }>();

  const flags = useFeatureFlags();
  const update = useUpdateFeatureFlags();

  const [tab, setTab] = useState<SettingsTab>(isSettingsTab(params.tab) ? params.tab : 'templates');
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const [recordsEnabled, setRecordsEnabled] = useState(false);
  const [linkChannel, setLinkChannel] = useState<LinkChannel>(
    DEFAULT_COMPLIANCE_CONFIG.default_form_link_channel,
  );
  const [reminderDays, setReminderDays] = useState(String(DEFAULT_COMPLIANCE_CONFIG.reminder_cadence_days));
  const [expiryDays, setExpiryDays] = useState(String(DEFAULT_COMPLIANCE_CONFIG.form_link_expiry_days));

  // Hydrate once from the stored config (render-time guard, no effect/loop).
  const savedEnabled = flags.data?.resolved?.compliance_records_enabled ?? false;
  if (flags.data && hydratedKey !== 'loaded') {
    const cfg = { ...DEFAULT_COMPLIANCE_CONFIG, ...(flags.data.raw.compliance ?? {}) };
    setRecordsEnabled(savedEnabled);
    setLinkChannel(cfg.default_form_link_channel);
    setReminderDays(String(cfg.reminder_cadence_days));
    setExpiryDays(String(cfg.form_link_expiry_days));
    setHydratedKey('loaded');
  }

  // Work out what is stored in the same shape as the form, so an untouched form is never "changed".
  const storedConfig = { ...DEFAULT_COMPLIANCE_CONFIG, ...(flags.data?.raw.compliance ?? {}) };
  const form = JSON.stringify([recordsEnabled, linkChannel, reminderDays.trim(), expiryDays.trim()]);
  const hasChanges =
    hydratedKey === 'loaded' &&
    form !==
      JSON.stringify([
        savedEnabled,
        storedConfig.default_form_link_channel,
        String(storedConfig.reminder_cadence_days),
        String(storedConfig.form_link_expiry_days),
      ]);
  const [justSaved, markSaved] = useJustSaved(form);
  const leaveGuard = useLeaveGuard({ dirty: isAdmin && hasChanges && !justSaved });
  const insets = useSafeAreaInsets();
  const [barHeight, setBarHeight] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);

  const header = <Stack.Screen options={{ headerShown: true, title: 'Compliance settings' }} />;

  if (!isAdmin) {
    return (
      <Screen>
        {header}
        <EmptyState
          title="Admins only"
          message="Only business admins can change compliance settings."
        />
      </Screen>
    );
  }

  if (flags.isLoading) {
    return (
      <Screen padded={false}>
        {header}
        <DetailSkeleton />
      </Screen>
    );
  }

  if (flags.isError || !flags.data) {
    return (
      <Screen>
        {header}
        <ErrorState
          message={
            flags.error instanceof ApiError ? flags.error.message : 'Could not load settings.'
          }
          onRetry={() => void flags.refetch()}
        />
      </Screen>
    );
  }

  function handleSave() {
    // Settings with no control here keep their stored values (the web General panel does the same).
    const stored: ComplianceConfig = {
      ...DEFAULT_COMPLIANCE_CONFIG,
      ...(flags.data?.raw.compliance ?? {}),
    };
    const config: ComplianceConfig = {
      ...stored,
      default_form_link_channel: linkChannel,
      reminder_cadence_days: clampInt(reminderDays, 0, 90, DEFAULT_COMPLIANCE_CONFIG.reminder_cadence_days),
      form_link_expiry_days: clampInt(expiryDays, 1, 90, DEFAULT_COMPLIANCE_CONFIG.form_link_expiry_days),
    };
    setSaveError(null);
    update.mutate(
      { compliance_records_enabled: recordsEnabled, compliance: config },
      {
        onSuccess: () => {
          hapticSuccess();
          markSaved();
          // The days as saved: a blank or out-of-range number is brought into range.
          setReminderDays(String(config.reminder_cadence_days));
          setExpiryDays(String(config.form_link_expiry_days));
          toast.success('Compliance settings saved.');
        },
        onError: (error) => {
          hapticWarning();
          setSaveError(error instanceof ApiError ? error.message : 'Could not save settings.');
        },
      },
    );
  }

  function handleRefresh() {
    void flags.refetch();
    // The Templates and Service requirements panels own their queries.
    void queryClient.invalidateQueries({ queryKey: queryKeys.compliance.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.services.all() });
  }

  return (
    // Scrolls with the keyboard (AP-9): the template and requirement fields lift clear of it.
    <Screen
      scroll
      keyboardAvoiding
      bottomInset={false}
      contentContainerStyle={styles.content}
      contentBottomPadding={hasChanges ? barHeight : insets.bottom}
      footer={
        <StickySaveBar
          hasChanges={hasChanges}
          isSaving={update.isPending}
          label="Save settings"
          error={saveError}
          onSave={handleSave}
          onHeight={setBarHeight}
        />
      }
      refreshControl={<RefreshControl refreshing={flags.isRefetching} onRefresh={handleRefresh} />}>
      {header}
      <Segmented options={TAB_OPTIONS} value={tab} onChange={setTab} />

      {tab === 'templates' ? <ComplianceTemplatesPanel /> : null}

      {tab === 'requirements' ? (
        <ComplianceServiceRequirementsPanel complianceEnabled={savedEnabled} />
      ) : null}

      {tab === 'general' ? (
        <>
          <SectionCard>
            <SectionCard.Header
              eyebrow="Compliance"
              title="Compliance records"
              description="Track consent forms, patch tests and other records against bookings."
            />
            <SectionCard.Body>
              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text variant="bodyMedium">Enable compliance records</Text>
                  <Text variant="caption" tone="muted">
                    Turns the compliance dashboard, forms and booking checks on for this business.
                  </Text>
                </View>
                <Switch
                  value={recordsEnabled}
                  onValueChange={setRecordsEnabled}
                  trackColor={{ true: colors.brand }}
                  accessibilityLabel="Enable compliance records"
                />
              </View>
            </SectionCard.Body>
          </SectionCard>

          <SectionCard>
            <SectionCard.Header
              eyebrow="Form links"
              title="Sending and reminders"
              description="How form links are sent, how long they last and when clients are nudged."
            />
            <SectionCard.Body style={styles.cardBody}>
              <View style={styles.field}>
                <Text variant="label" tone="secondary">
                  Send form links by
                </Text>
                <Segmented options={LINK_CHANNEL_OPTIONS} value={linkChannel} onChange={setLinkChannel} />
                {linkChannel !== 'email' ? (
                  <Text variant="caption" tone="muted">
                    SMS uses your plan’s messaging allowance; if SMS can’t be sent we email the link instead so it always reaches the client.
                  </Text>
                ) : null}
              </View>
              <Input
                label="Remind clients before a form runs out (days)"
                value={reminderDays}
                onChangeText={setReminderDays}
                keyboardType="number-pad"
                helper="How many days before a form runs out we ask the client to fill it in again. Set 0 to turn these reminders off."
              />
              <Input
                label="How long a form link works (days)"
                value={expiryDays}
                onChangeText={setExpiryDays}
                keyboardType="number-pad"
                // Web QA FD-7 (2026-09-23): booking links last until the end of the
                // appointment day, whatever this is set to.
                helper="How long a form link stays valid after you send it. A link sent for a booking lasts at least until the end of the appointment day."
              />
            </SectionCard.Body>
          </SectionCard>
        </>
      ) : null}

      <View style={styles.spacer} />
      {leaveGuard.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Screen pads the column (spacing.base) and the bottom safe area itself.
  content: {
    gap: spacing.base,
  },
  cardBody: {
    gap: spacing.base,
  },
  field: {
    gap: spacing.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  switchText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  spacer: {
    height: spacing.xl,
  },
});
