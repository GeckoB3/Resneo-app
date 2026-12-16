/**
 * Small parts of the Collective area, each the app's version of a web piece
 * (`CollectivePills`, `CollectiveTodoStrip`, `CollectiveHostingControls` and the venue cards of
 * `CollectiveAreaClient`, 2026-09-17).
 */
import { endSharingLine } from '@/lib/collective-area/client-sharing-lines';
import { useClientSharingStatus } from '@/lib/queries/useClientSharing';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { LeaveCollectiveSheet } from '@/components/linked/LeaveCollectiveSheet';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { areaCopy, HOST_TRANSFER_CONSENT_VERSION } from '@/lib/collective-area/copy';
import {
  groupStatus,
  venueCountsLine,
  type CollectiveCalendarGroup,
  type CollectiveTodo,
  type SyncStatus,
} from '@/lib/collective-area/model';
import { useCollectiveMembersPatch } from '@/lib/queries/useCollectiveArea';
import {
  collectiveNameClashes,
  COLLECTIVE_NAME_MAX,
  namedMembers,
  tidyCollectiveName,
} from '@/lib/collective-area/names';
import { useDissolveCollective } from '@/lib/queries/useCollectives';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { ServiceCollectiveBlock } from '@/types/services-manage';

// ---------------------------------------------------------------------------
// Status badges (web VenueSyncPill)
// ---------------------------------------------------------------------------

const SYNC_BADGE: Record<ServiceCollectiveBlock['status'], { label: string; tone: BadgeTone }> = {
  up_to_date: { label: areaCopy('common.pill.upToDate'), tone: 'success' },
  updating: { label: areaCopy('common.pill.updating'), tone: 'brand' },
  setting_up: { label: areaCopy('common.pill.settingUp'), tone: 'brand' },
  failed: { label: areaCopy('common.pill.couldNotUpdate'), tone: 'danger' },
  hidden: { label: areaCopy('common.pill.hidden'), tone: 'warning' },
  paused: { label: areaCopy('common.pill.paused'), tone: 'warning' },
};

export function SyncBadge({ status, label }: { status: ServiceCollectiveBlock['status'] | SyncStatus; label?: string | null }) {
  const badge = SYNC_BADGE[status];
  return <Badge label={label ?? badge.label} tone={badge.tone} />;
}

// ---------------------------------------------------------------------------
// What needs you
// ---------------------------------------------------------------------------

export function TodoStrip({
  todos,
  onOpenService,
  onOpenVenue,
  onRetry,
  onSwitchOn,
}: {
  todos: CollectiveTodo[];
  onOpenService?: (serviceId: string) => void;
  onOpenVenue?: (venueId: string) => void;
  onRetry?: (venueId: string) => void;
  /** A page service switched off at the host goes back on (CQ-13). */
  onSwitchOn?: (serviceId: string) => void;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  if (todos.length === 0) return null;
  return (
    <View style={[styles.todo, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      <Text variant="label">{areaCopy('ov.todo.heading')}</Text>
      {todos.map((todo) => {
        const action = todo.action;
        const onPress = !action
          ? null
          : action.kind === 'payments'
            ? () => router.push('/manage/plan' as Href)
            : action.kind === 'forms'
              ? () => router.push('/manage/compliance-settings' as Href)
              : action.kind === 'service' && onOpenService
                ? () => onOpenService(action.serviceId)
                : action.kind === 'venue_calendars' && onOpenVenue
                  ? () => onOpenVenue(action.venueId)
                  : action.kind === 'retry' && onRetry
                    ? () => onRetry(action.venueId)
                    : action.kind === 'switch_on' && onSwitchOn
                      ? () => onSwitchOn(action.serviceId)
                      : null;
        return (
          <View key={todo.id} style={styles.todoRow}>
            <Text variant="bodySmall">{todo.text}</Text>
            {action && onPress ? (
              <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8}>
                <Text variant="label" tone="brand">
                  {action.label}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// One card per venue: its name, how up to date it is, and what it carries
// ---------------------------------------------------------------------------

export function VenueHealthCards({
  groups,
  onRetry,
  retryingVenueId,
  canRetry,
  lapsedVenueIds,
  myVenueId = null,
}: {
  groups: CollectiveCalendarGroup[];
  onRetry: (venueId: string) => void;
  /** The venue whose updates are running now, for its button's spinner. */
  retryingVenueId: string | null;
  /** The host runs a venue's updates; a member reads its card only. */
  canRetry: boolean;
  /** Venues whose plan has lapsed: the page leaves their calendars out, so their cards say so. */
  lapsedVenueIds?: ReadonlySet<string>;
  /** The viewer's own venue, whose lapsed card reads "Your calendars". */
  myVenueId?: string | null;
}) {
  if (groups.length === 0) return null;
  return (
    <View style={styles.cards}>
      {groups.map((group) => {
        const lapsed = lapsedVenueIds?.has(group.venue_id) === true;
        const status = lapsed ? 'up_to_date' : groupStatus(group);
        const retrying = retryingVenueId === group.venue_id;
        return (
          <Card key={group.venue_id} style={styles.venueCard}>
            <View style={styles.rowBetween}>
              <Text variant="label" style={styles.flex1} numberOfLines={2}>
                {group.is_host ? areaCopy('svc.cal.venueYou', { venue: group.venue_name }) : group.venue_name}
              </Text>
              <SyncBadge status={lapsed ? 'hidden' : status} />
            </View>
            <Text variant="caption" tone="secondary">
              {lapsed
                ? areaCopy(group.venue_id === myVenueId ? 'ov.venue.lapsedLineYou' : 'ov.venue.lapsedLine')
                : venueCountsLine(group)}
            </Text>
            {status === 'failed' ? (
              <>
                <Text variant="caption" tone="danger">
                  {group.sync.failed[0]?.message ?? areaCopy('ov.venue.failed')}
                </Text>
                {canRetry ? (
                  <Button
                    label={areaCopy('svc.save.retry')}
                    variant="ghost"
                    size="sm"
                    loading={retrying}
                    disabled={retryingVenueId !== null}
                    onPress={() => onRetry(group.venue_id)}
                  />
                ) : null}
              </>
            ) : null}
            {/* An update not reached yet can be run now, so a stuck "Updating" always has a way out
                (web 2026-10-28: a copy was left behind for four weeks on staging). */}
            {status === 'updating' && canRetry ? (
              <>
                <Text variant="caption" tone="secondary">
                  {areaCopy('ov.venue.updating')}
                </Text>
                <Button
                  label={areaCopy('ov.venue.updateNow')}
                  variant="ghost"
                  size="sm"
                  loading={retrying}
                  disabled={retryingVenueId !== null}
                  accessibilityLabel={`${areaCopy('ov.venue.updateNow')}: ${group.venue_name}`}
                  onPress={() => onRetry(group.venue_id)}
                />
              </>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Moving the hosting (web HostingRequestBanner, PausedHostingBanner, HostingConsentDialog)
// ---------------------------------------------------------------------------

function HostingConsentSheet({
  visible,
  onClose,
  collectiveName,
  hostName,
  onAccept,
  busy,
  error,
}: {
  visible: boolean;
  onClose: () => void;
  collectiveName: string;
  hostName: string;
  onAccept: () => void;
  busy: boolean;
  error: string | null;
}) {
  const { colors } = useTheme();
  const [agreed, setAgreed] = useState(false);
  return (
    <Sheet visible={visible} onClose={busy ? () => undefined : onClose}>
      <View style={styles.sheetBody}>
        <Text variant="subheading">{areaCopy('transfer.accept.title', { collective: collectiveName })}</Text>
        {error ? (
          <Text variant="bodySmall" tone="danger">
            {error}
          </Text>
        ) : null}
        {[
          areaCopy('transfer.accept.1'),
          areaCopy('transfer.accept.2', { host: hostName }),
          areaCopy('transfer.accept.3', { collective: collectiveName }),
          areaCopy('transfer.accept.4'),
        ].map((line) => (
          <Text key={line} variant="bodySmall" tone="secondary">
            {`• ${line}`}
          </Text>
        ))}
        <View style={styles.rowBetween}>
          <Text variant="label" style={styles.flex1}>
            {areaCopy('transfer.accept.consent', { collective: collectiveName })}
          </Text>
          <Switch
            value={agreed}
            onValueChange={setAgreed}
            accessibilityLabel={areaCopy('transfer.accept.consent', { collective: collectiveName })}
            trackColor={{ true: colors.brand, false: colors.border }}
            thumbColor={colors.surfaceRaised}
          />
        </View>
        <Button
          label={areaCopy('transfer.accept.confirm')}
          fullWidth
          disabled={!agreed || busy}
          loading={busy}
          onPress={onAccept}
        />
        <Button label="Go back" variant="secondary" fullWidth disabled={busy} onPress={onClose} />
      </View>
    </Sheet>
  );
}

export function HostingRequestBanner({
  collectiveId,
  collectiveName,
  hostName,
}: {
  collectiveId: string;
  collectiveName: string;
  hostName: string;
}) {
  const { colors } = useTheme();
  const patch = useCollectiveMembersPatch(collectiveId);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answer = (body: Record<string, unknown>) => {
    setError(null);
    patch.mutate(body, {
      onSuccess: () => setReviewing(false),
      onError: (err) => setError(err instanceof ApiError ? err.message : 'That did not go through. Please try again.'),
    });
  };

  return (
    <View style={[styles.banner, { backgroundColor: colors.brandSubtle, borderColor: colors.brand }]}>
      <Text variant="label">{areaCopy('transfer.request.title', { host: hostName, collective: collectiveName })}</Text>
      <Text variant="bodySmall" tone="secondary">
        {areaCopy('notify.hostRequest.body', { collective: collectiveName })}
      </Text>
      {error && !reviewing ? (
        <Text variant="bodySmall" tone="danger">
          {error}
        </Text>
      ) : null}
      <View style={styles.buttonRow}>
        <Button label={areaCopy('transfer.review')} size="sm" disabled={patch.isPending} onPress={() => setReviewing(true)} />
        <Button
          label={areaCopy('transfer.decline')}
          size="sm"
          variant="secondary"
          disabled={patch.isPending}
          onPress={() => answer({ action: 'decline_host' })}
        />
      </View>
      <HostingConsentSheet
        visible={reviewing}
        onClose={() => setReviewing(false)}
        collectiveName={collectiveName}
        hostName={hostName}
        busy={patch.isPending}
        error={error}
        onAccept={() => answer({ action: 'accept_host', consent_version: HOST_TRANSFER_CONSENT_VERSION })}
      />
    </View>
  );
}

/**
 * Venues whose subscription has lapsed, so the page leaves their calendars out (web
 * `CollectiveLapsedNotice`, 2026-11-04): the page checks each plan on every load, so without this the
 * area still said a lapsed venue's services were on the page. One line per venue; the viewer's own
 * reads "Your subscription".
 */
export function LapsedVenuesNotice({
  collectiveName,
  myVenueId,
  members,
}: {
  collectiveName: string;
  myVenueId: string;
  members: { venueId: string; venueName: string; status: string; lapsed?: boolean }[];
}) {
  const { colors } = useTheme();
  const lapsed = members.filter((m) => m.status === 'active' && m.lapsed);
  if (lapsed.length === 0) return null;
  return (
    <View
      testID="collective-lapsed-notice"
      style={[styles.banner, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}
    >
      {lapsed.map((m) => (
        <Text key={m.venueId} variant="bodySmall">
          {m.venueId === myVenueId
            ? areaCopy('ov.lapsed.you', { collective: collectiveName })
            : areaCopy('ov.lapsed.venue', { venue: m.venueName, collective: collectiveName })}
        </Text>
      ))}
    </View>
  );
}

/**
 * What staff in the collective call a business, when two share a name (web `CollectiveNameDialog`,
 * 2026-11-05). The host names any business from the Venues tab; a business names itself from the
 * notice above the tabs. Clients never see the name.
 */
export function CollectiveNameSheet({
  visible,
  onClose,
  collectiveId,
  collectiveName,
  venueId,
  venueName,
  current,
}: {
  visible: boolean;
  onClose: () => void;
  collectiveId: string;
  collectiveName: string;
  venueId: string;
  venueName: string;
  current: string | null;
}) {
  const patch = useCollectiveMembersPatch(collectiveId);
  const [value, setValue] = useState(current ?? '');
  const [error, setError] = useState<string | null>(null);
  const [shownFor, setShownFor] = useState<string | null>(null);
  // Start from the current name each time the sheet opens for a business.
  const key = visible ? `${venueId}:${current ?? ''}` : null;
  if (key !== shownFor) {
    setShownFor(key);
    if (key) {
      setValue(current ?? '');
      setError(null);
    }
  }
  const trimmed = tidyCollectiveName(value);
  const save = (name: string | null) => {
    setError(null);
    patch.mutate(
      { action: 'set_name', venueId, name_in_collective: name },
      {
        onSuccess: onClose,
        onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not save the name. Please try again.'),
      },
    );
  };
  return (
    // A short form: the default lifts the whole sheet above the keyboard, so Save stays in reach.
    <Sheet visible={visible} onClose={patch.isPending ? () => undefined : onClose}>
      <View style={styles.sheetBody}>
        <Text variant="subheading">{areaCopy('names.dialog.title', { venue: venueName })}</Text>
        <Text variant="bodySmall" tone="secondary">
          {areaCopy('names.dialog.intro', { collective: collectiveName, venue: venueName })}
        </Text>
        <Input
          testID="collective-name-input"
          label={areaCopy('names.field', { collective: collectiveName })}
          helper={areaCopy('names.hint')}
          value={value}
          onChangeText={setValue}
          maxLength={COLLECTIVE_NAME_MAX}
          autoCorrect={false}
        />
        {error ? (
          <Text variant="bodySmall" tone="danger">
            {error}
          </Text>
        ) : null}
        <Button
          label={areaCopy('names.save')}
          fullWidth
          disabled={!trimmed || trimmed === (current ?? '') || patch.isPending}
          loading={patch.isPending}
          onPress={() => save(trimmed)}
        />
        {current ? (
          <Button
            label={areaCopy('names.clear')}
            variant="secondary"
            fullWidth
            disabled={patch.isPending}
            onPress={() => save(null)}
          />
        ) : null}
        <Button label="Go back" variant="secondary" fullWidth disabled={patch.isPending} onPress={onClose} />
      </View>
    </Sheet>
  );
}

/**
 * Asks for names when two businesses in the collective share one (web `CollectiveNameNotice`,
 * 2026-11-05). The host is sent to the Venues tab; a member that shares the name chooses its own
 * here; a member with a name sees it and can change it. Older servers send no own names: nothing.
 */
export function CollectiveNameNotice({
  collectiveId,
  collectiveName,
  isHost,
  myVenueId,
  members,
  onOpenVenues,
}: {
  collectiveId: string;
  collectiveName: string;
  isHost: boolean;
  myVenueId: string;
  members: { venueId: string; status: string; ownName?: string; nameInCollective?: string | null }[];
  onOpenVenues: () => void;
}) {
  const { colors } = useTheme();
  const [naming, setNaming] = useState(false);
  const named = namedMembers(members);
  if (named.length === 0) return null;
  const clashes = collectiveNameClashes(named);
  const me = named.find((m) => m.venueId === myVenueId) ?? null;
  const myClash = clashes.find((c) => c.venueIds.includes(myVenueId)) ?? null;
  const warn = [styles.banner, { backgroundColor: colors.warningSurface, borderColor: colors.warning }];

  if (isHost) {
    if (clashes.length === 0) return null;
    return (
      <View testID="collective-name-notice" style={warn}>
        {clashes.map((c) => (
          <Text key={c.name} variant="bodySmall">
            {areaCopy('names.todo.host', { collective: collectiveName, name: c.name })}
          </Text>
        ))}
        <Button label={areaCopy('names.todo.hostButton')} variant="secondary" size="sm" onPress={onOpenVenues} />
      </View>
    );
  }

  if (!me || me.status !== 'active') return null;
  const chosen = me.nameInCollective ?? null;
  if (!myClash && !chosen) return null;
  return (
    <>
      {myClash ? (
        <View testID="collective-name-notice" style={warn}>
          <Text variant="bodySmall">{areaCopy('names.todo.member', { collective: collectiveName, name: myClash.name })}</Text>
          <Button label={areaCopy('names.set')} variant="secondary" size="sm" onPress={() => setNaming(true)} />
        </View>
      ) : (
        <View testID="collective-name-notice" style={styles.nameLine}>
          <Text variant="bodySmall" tone="secondary">
            {areaCopy('names.knownAsYou', { collective: collectiveName, name: chosen! })}
          </Text>
          <Button label={areaCopy('names.change')} variant="ghost" size="sm" onPress={() => setNaming(true)} />
        </View>
      )}
      <CollectiveNameSheet
        visible={naming}
        onClose={() => setNaming(false)}
        collectiveId={collectiveId}
        collectiveName={collectiveName}
        venueId={myVenueId}
        venueName={me.ownName}
        current={chosen}
      />
    </>
  );
}

export function PausedHostingBanner({
  collectiveId,
  collectiveName,
  formerHostName,
}: {
  collectiveId: string;
  collectiveName: string;
  formerHostName: string;
}) {
  const { colors } = useTheme();
  const patch = useCollectiveMembersPatch(collectiveId);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <View style={[styles.banner, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      <Text variant="label">{areaCopy('transfer.paused.title', { collective: collectiveName })}</Text>
      <Text variant="bodySmall" tone="secondary">
        {areaCopy('transfer.paused.body', { collective: collectiveName })}
      </Text>
      <View style={styles.buttonRow}>
        <Button label={areaCopy('transfer.paused.takeOver')} size="sm" onPress={() => setReviewing(true)} />
      </View>
      <HostingConsentSheet
        visible={reviewing}
        onClose={() => setReviewing(false)}
        collectiveName={collectiveName}
        hostName={formerHostName}
        busy={patch.isPending}
        error={error}
        onAccept={() => {
          setError(null);
          patch.mutate(
            { action: 'take_over_hosting', consent_version: HOST_TRANSFER_CONSENT_VERSION },
            {
              onSuccess: () => setReviewing(false),
              onError: (err) =>
                setError(err instanceof ApiError ? err.message : 'That did not go through. Please try again.'),
            },
          );
        }}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Ending the collective (web EndCollectiveSection)
// ---------------------------------------------------------------------------

export function EndCollectiveCard({
  collectiveId,
  collectiveName,
  onEnded,
}: {
  collectiveId: string;
  collectiveName: string;
  onEnded: () => void;
}) {
  const { colors } = useTheme();
  const dissolve = useDissolveCollective();
  const [open, setOpen] = useState(false);
  // Shared client lists (web 2026-11-15): "Every venue keeps every client it holds today."
  const sharing = useClientSharingStatus(open ? collectiveId : null, { pollWhileRunning: false });
  const endLine = endSharingLine(sharing.data);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === collectiveName.trim().toLowerCase();

  const close = () => {
    if (dissolve.isPending) return;
    setOpen(false);
    setTyped('');
    setError(null);
  };

  return (
    <Card style={[styles.endCard, { borderColor: colors.danger }]}>
      <Text variant="label">{areaCopy('dissolve.sectionTitle')}</Text>
      <Text variant="caption" tone="secondary">
        {areaCopy('dissolve.hint')}
      </Text>
      <Button
        label={areaCopy('dissolve.button', { collective: collectiveName })}
        variant="secondary"
        customColors={{ background: colors.surfaceRaised, text: colors.danger, border: colors.danger }}
        onPress={() => setOpen(true)}
      />
      <Sheet visible={open} onClose={close} keyboardAvoidance="overlay">
        <View style={styles.sheetBody}>
          <Text variant="subheading">{areaCopy('dissolve.title', { collective: collectiveName })}</Text>
          <Text variant="bodySmall" tone="secondary">
            {areaCopy('dissolve.message', { collective: collectiveName })}
          </Text>
          {endLine ? (
            <Text variant="bodySmall" testID="end-sharing-line">
              {endLine}
            </Text>
          ) : null}
          <Input
            label={areaCopy('dissolve.typeToConfirm', { collective: collectiveName })}
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {error ? (
            <Text variant="bodySmall" tone="danger">
              {error}
            </Text>
          ) : null}
          <Button
            label={areaCopy('dissolve.button', { collective: collectiveName })}
            variant="danger"
            fullWidth
            disabled={!matches || dissolve.isPending}
            loading={dissolve.isPending}
            onPress={() =>
              dissolve.mutate(collectiveId, {
                onSuccess: () => {
                  setOpen(false);
                  onEnded();
                },
                onError: (err) =>
                  setError(err instanceof ApiError ? err.message : 'Could not end the collective. Please try again.'),
              })
            }
          />
          <Button label="Go back" variant="secondary" fullWidth disabled={dissolve.isPending} onPress={close} />
        </View>
      </Sheet>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Leaving, for a member (web `leave.*`)
// ---------------------------------------------------------------------------

/**
 * A member leaves from here (2026-10-28): while the venue is in a live collective the More tab
 * shows one collective row, Manage Collective, rather than that and Venue collectives side by side,
 * so leaving has to be reachable from the area itself. The sheet is the one leave sheet (CQ-10.1):
 * what leaving changes, the last-member warning, then the review on Venue collectives.
 */
export function LeaveCollectiveCard({
  collectiveId,
  collectiveName,
  onLeft,
}: {
  collectiveId: string;
  collectiveName: string;
  /** Kept for callers; the sheet reads the host's name with what leaving changes. */
  hostName?: string;
  onLeft: () => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <Card style={[styles.endCard, { borderColor: colors.border }]}>
      <Button
        label={areaCopy('leave.confirm', { collective: collectiveName })}
        variant="secondary"
        customColors={{ background: colors.surfaceRaised, text: colors.danger, border: colors.danger }}
        onPress={() => setOpen(true)}
      />
      <LeaveCollectiveSheet
        collective={{ id: collectiveId, name: collectiveName, serviceModel: 'replicas' }}
        visible={open}
        onClose={() => setOpen(false)}
        onLeft={onLeft}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  todo: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: spacing.md,
    gap: spacing.sm,
  },
  todoRow: { gap: spacing.xxs },
  cards: { gap: spacing.sm },
  venueCard: { gap: spacing.xs },
  banner: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: spacing.md,
    gap: spacing.sm,
  },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  sheetBody: { gap: spacing.md },
  nameLine: { gap: spacing.xs, alignItems: 'flex-start' },
  endCard: { gap: spacing.sm, borderWidth: StyleSheet.hairlineWidth },
});
