import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { StatusPill } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Text } from '@/components/ui/Text';
import { useVenueToday } from '@/lib/dates/use-venue-today';
import { useMarkOfflineDiaryShowing } from '@/lib/offline-diary/banner-state';
import {
  formatSavedAt,
  OFFLINE_DIARY_EMPTY_DAY,
  OFFLINE_DIARY_NONE_MESSAGE,
  OFFLINE_DIARY_NONE_TITLE,
  OFFLINE_DIARY_UNAVAILABLE_MESSAGE,
  OFFLINE_DIARY_UNAVAILABLE_TITLE,
  offlineDiaryBannerText,
  timeRangeLabel,
  workingHoursLabel,
} from '@/lib/offline-diary/copy';
import { offlineDaysToShow, type OfflineDiaryDay, type OfflineDiarySnapshot } from '@/lib/offline-diary/snapshot';
import { isOfflineDiarySupported, loadOfflineDiary, offlineDiarySiteKey } from '@/lib/offline-diary/store';
import { useChosenSiteId, whenChosenSiteReady } from '@/lib/sites/active-site';
import { useAuth } from '@/providers/AuthProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

type LoadState = { status: 'loading' } | { status: 'ready'; snapshot: OfflineDiarySnapshot | null };

/** Read this person's saved diary for the site in use. */
function useSavedOfflineDiary(): LoadState {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const chosenSiteId = useChosenSiteId();
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    if (!userId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- nothing to read for a signed-out phone
      setState({ status: 'ready', snapshot: null });
      return;
    }
    void (async () => {
      // The site choice is read from SecureStore at launch; wait for it so the right copy is read.
      await whenChosenSiteReady().catch(() => undefined);
      const snapshot = await loadOfflineDiary(userId, offlineDiarySiteKey(chosenSiteId));
      if (active) setState({ status: 'ready', snapshot });
    })();
    return () => {
      active = false;
    };
  }, [userId, chosenSiteId]);

  return state;
}

type Props = {
  /** Shown while the saved copy is read, and when there is none. Defaults to a plain message. */
  fallback?: ReactNode;
  /** Shown when there is no saved copy, in place of `fallback`. */
  none?: ReactNode;
};

/**
 * The saved diary, read only (AP-7, UX plan Phase 6): today's and tomorrow's appointments as they
 * were when the diary last loaded with a connection. Shown on a cold start with no connection and
 * on the Calendar tab when it is offline with nothing loaded.
 *
 * There is nothing to press that changes anything: no new booking, no status, no drag, no check
 * out. A phone number (when one was saved) opens the phone's dialler, which needs no data.
 */
export function OfflineDiaryView({ fallback, none = fallback }: Props) {
  const state = useSavedOfflineDiary();
  const snapshot = state.status === 'ready' ? state.snapshot : null;
  // The Calendar tab stays mounted behind the other tabs, which need the app-wide offline line.
  const onScreen = useIsFocused();
  useMarkOfflineDiaryShowing(onScreen && snapshot !== null);

  if (state.status === 'loading') return <>{fallback ?? null}</>;
  if (!snapshot) {
    // A build that cannot keep the diary must not promise to (1.3.1 and older, owner 4 Dec 2026).
    const canSave = isOfflineDiarySupported();
    return (
      <>
        {none ?? (
          <Screen>
            <EmptyState
              title={canSave ? OFFLINE_DIARY_NONE_TITLE : OFFLINE_DIARY_UNAVAILABLE_TITLE}
              message={canSave ? OFFLINE_DIARY_NONE_MESSAGE : OFFLINE_DIARY_UNAVAILABLE_MESSAGE}
            />
          </Screen>
        )}
      </>
    );
  }
  return <SavedDiary snapshot={snapshot} />;
}

function SavedDiary({ snapshot }: { snapshot: OfflineDiarySnapshot }) {
  const { colors } = useTheme();
  const today = useVenueToday(snapshot.timeZone);
  const days = useMemo(() => offlineDaysToShow(snapshot, today), [snapshot, today]);
  const [picked, setPicked] = useState<string | null>(null);
  const date = days.some((d) => d.date === picked) ? (picked as string) : (days[0]?.date ?? today);
  const day = days.find((d) => d.date === date) ?? null;
  const banner = offlineDiaryBannerText(formatSavedAt(snapshot.savedAt, snapshot.timeZone));

  const options = days.map((d) => ({ value: d.date, label: d.date === today ? 'Today' : 'Tomorrow' }));

  return (
    <Screen padded={false} scroll={false}>
      <View
        testID="offline-diary-banner"
        accessibilityLiveRegion="polite"
        style={[styles.banner, { backgroundColor: colors.warningSurface, borderBottomColor: colors.warning }]}>
        <Text variant="caption" color={colors.warning} style={styles.bannerText}>
          {banner}
        </Text>
      </View>
      {options.length > 1 ? (
        <View style={styles.toolbar}>
          <Segmented value={date} onChange={setPicked} options={options} />
        </View>
      ) : null}
      <ScrollView contentContainerStyle={styles.content} testID="offline-diary">
        {snapshot.venueName ? (
          <Text variant="overline" tone="muted">
            {snapshot.venueName}
          </Text>
        ) : null}
        <DayList day={day} />
      </ScrollView>
    </Screen>
  );
}

function DayList({ day }: { day: OfflineDiaryDay | null }) {
  const { colors } = useTheme();
  const calendars = (day?.calendars ?? []).filter(
    (c) => c.bookings.length > 0 || c.blocks.length > 0 || c.workingHours.length > 0,
  );
  const total = calendars.reduce((n, c) => n + c.bookings.length, 0);
  if (!day || total === 0) {
    return (
      <Text variant="bodySmall" tone="secondary" style={styles.emptyDay}>
        {OFFLINE_DIARY_EMPTY_DAY}
      </Text>
    );
  }
  return (
    <View style={styles.calendars}>
      {calendars.map((calendar) => (
        <View
          key={calendar.id}
          style={[styles.card, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <Text variant="subheading" accessibilityRole="header">
              {calendar.name}
            </Text>
            <Text variant="caption" tone="muted">
              {workingHoursLabel(calendar.workingHours)}
            </Text>
          </View>
          {calendar.bookings.map((booking) => (
            <View
              key={booking.id}
              style={[styles.row, { borderTopColor: colors.border }]}
              accessible
              accessibilityLabel={[
                timeRangeLabel(booking.startTime, booking.endTime),
                booking.guestName,
                booking.personLabel,
                booking.serviceName,
                booking.arrived ? 'Arrived' : booking.status,
              ]
                .filter(Boolean)
                .join(', ')}>
              <Text variant="label" style={styles.time}>
                {timeRangeLabel(booking.startTime, booking.endTime)}
              </Text>
              <View style={styles.rowBody}>
                <Text variant="bodyMedium">
                  {booking.guestName}
                  {booking.personLabel ? ` (${booking.personLabel})` : ''}
                </Text>
                <Text variant="bodySmall" tone="secondary">
                  {booking.serviceName}
                </Text>
                {booking.phone ? <PhoneLink phone={booking.phone} /> : null}
              </View>
              <View style={styles.status}>
                {booking.arrived ? (
                  <Text variant="caption" tone="success">
                    Arrived
                  </Text>
                ) : (
                  <StatusPill status={booking.status} />
                )}
              </View>
            </View>
          ))}
          {calendar.blocks.map((block, index) => (
            <View key={`block-${index}`} style={[styles.row, { borderTopColor: colors.border }]}>
              <Text variant="label" tone="muted" style={styles.time}>
                {timeRangeLabel(block.startTime, block.endTime)}
              </Text>
              <Text variant="bodySmall" tone="muted" style={styles.rowBody}>
                {block.reason ? `Blocked: ${block.reason}` : 'Blocked'}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Calling needs no data connection, so the number stays usable. */
function PhoneLink({ phone }: { phone: string }) {
  return (
    <Pressable
      onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => undefined)}
      accessibilityRole="link"
      accessibilityLabel={`Call ${phone}`}
      hitSlop={spacing.sm}>
      <Text variant="bodySmall" tone="brand">
        {phone}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  bannerText: {
    textAlign: 'center',
  },
  toolbar: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.md,
  },
  content: {
    padding: spacing.base,
    paddingBottom: spacing['3xl'],
    gap: spacing.md,
  },
  emptyDay: {
    textAlign: 'center',
    marginTop: spacing.xl,
  },
  calendars: {
    gap: spacing.md,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  cardHeader: {
    padding: spacing.md,
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  time: {
    minWidth: 104,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  status: {
    alignItems: 'flex-end',
  },
});
