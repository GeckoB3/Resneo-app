import { Stack, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Switch, View } from 'react-native';

import { BookingActivityList } from '@/components/notifications/BookingActivityList';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { ListSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { hapticSuccess, hapticTap } from '@/lib/haptics';
import { groupByDay } from '@/lib/notifications/groupByDay';
import {
  hasLinkedBusinessActivity,
  NOTIFICATION_TAB_LABELS,
  visibleNotificationTabs,
  type NotificationTab,
} from '@/lib/notifications/notification-tabs';
import { parseNotificationRoute } from '@/lib/notifications/parseNotificationRoute';
import { relativeTime } from '@/lib/notifications/relativeTime';
import { useBookingActivity } from '@/lib/queries/useBookingActivity';
import { useLinkedVenues } from '@/lib/queries/useLinkedVenues';
import {
  useLinkedNotificationPrefs,
  useMarkNotificationsRead,
  useNotifications,
  useUpdateLinkedNotificationPrefs,
} from '@/lib/queries/useNotifications';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { BookingActivityFilter } from '@/types/booking-activity';
import {
  LINKED_NOTIFICATION_CATEGORIES,
  LINKED_NOTIFICATION_LABELS,
  type LinkedNotificationCategory,
  type VenueNotification,
} from '@/types/notifications';
import { usePullToRefresh } from '@/lib/queries/usePullToRefresh';

// ---------------------------------------------------------------------------
// Notification row
// ---------------------------------------------------------------------------

function NotificationRow({
  notification,
  isLast,
  onPress,
}: {
  notification: VenueNotification;
  isLast: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const unreadBg = !notification.read ? colors.brandSubtle : undefined;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${notification.title}${notification.read ? '' : ', unread'}`}
      style={({ pressed }) => [
        styles.row,
        !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
        { backgroundColor: pressed ? colors.surface : unreadBg ?? colors.surfaceRaised },
      ]}>
      {/* Unread dot marker */}
      <View style={styles.rowMarker}>
        {!notification.read ? (
          <View style={[styles.unreadDot, { backgroundColor: colors.brand }]} />
        ) : null}
      </View>
      <View style={styles.rowBody}>
        <View style={styles.rowTitleRow}>
          <Text variant="bodyMedium" numberOfLines={2} style={styles.rowTitle}>
            {notification.title}
          </Text>
          <Text variant="caption" tone="muted" style={styles.rowTime}>
            {relativeTime(notification.createdAt)}
          </Text>
        </View>
        {notification.body ? (
          <Text variant="bodySmall" tone="secondary" numberOfLines={3}>
            {notification.body}
          </Text>
        ) : null}
        {notification.actorVenueName ? (
          <Text variant="caption" tone="muted">
            {notification.actorVenueName}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Section header
// ---------------------------------------------------------------------------

function SectionHeader({ title }: { title: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.sectionHeader, { backgroundColor: colors.surface }]}>
      <Text variant="overline" tone="muted">
        {title}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Email preferences section (admin-only, §17.4)
// ---------------------------------------------------------------------------

function EmailPrefRow({
  category,
  value,
  disabled,
  onToggle,
}: {
  category: LinkedNotificationCategory;
  value: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { colors } = useTheme();
  const label = LINKED_NOTIFICATION_LABELS[category];
  const sentence = `Email me when a linked business ${label.charAt(0).toLowerCase()}${label.slice(1)}`;

  return (
    <View style={[styles.prefRow, { borderBottomColor: colors.border }]}>
      <Text variant="bodySmall" style={styles.prefLabel} tone="secondary">
        {sentence}
      </Text>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onToggle}
        trackColor={{ false: colors.border, true: colors.brand }}
        thumbColor={colors.surfaceRaised}
        accessibilityLabel={sentence}
      />
    </View>
  );
}

function EmailPrefsSection() {
  const { colors } = useTheme();
  const toast = useToast();
  const prefsQuery = useLinkedNotificationPrefs();
  const updatePrefs = useUpdateLinkedNotificationPrefs();

  const prefs = prefsQuery.data;

  const handleToggle = (category: LinkedNotificationCategory) => {
    if (!prefs) return;
    const next = !prefs[category];
    hapticTap();
    updatePrefs.mutate(
      { [category]: next },
      {
        onError: () => {
          toast.error('Could not save that change. Please try again.');
        },
      },
    );
  };

  return (
    <View style={styles.prefsContainer}>
      <View style={[styles.prefsSectionHeader, { borderBottomColor: colors.border }]}>
        <Text variant="label" tone="secondary">
          Email notifications
        </Text>
        <Text variant="caption" tone="muted" style={styles.prefsSubtitle}>
          Controls email channel only. In-app notifications always appear here.
        </Text>
      </View>

      <Card padded={false}>
        {prefsQuery.isLoading ? (
          <View style={styles.prefLoading}>
            <Text variant="bodySmall" tone="muted">
              Loading preferences…
            </Text>
          </View>
        ) : prefsQuery.isError ? (
          <View style={styles.prefLoading}>
            <Text variant="bodySmall" tone="danger">
              Could not load preferences.
            </Text>
          </View>
        ) : (
          LINKED_NOTIFICATION_CATEGORIES.map((cat) => (
            <EmailPrefRow
              key={cat}
              category={cat}
              value={prefs?.[cat] ?? false}
              disabled={updatePrefs.isPending || prefsQuery.isLoading}
              onToggle={() => handleToggle(cat)}
            />
          ))
        )}
      </Card>

      <Text variant="caption" tone="muted" style={styles.prefsNote}>
        Notes-only edits can be noisy; they email only if you turn the last option on.
        Emails go to your business&apos;s contact address and active admins.
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Linked businesses tab
// ---------------------------------------------------------------------------

/**
 * The "Linked businesses" tab: activity from linked businesses and collectives
 * (`account_link_notifications`), with the admin's email settings for it. This was the whole
 * bell screen before the Bookings tab (web booking-activity plan, BA2) and is unchanged.
 */
function LinkedBusinessesList({
  query,
  isAdmin,
}: {
  query: ReturnType<typeof useNotifications>;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const toast = useToast();
  const markRead = useMarkNotificationsRead();
  // The list polls; the spinner answers a pull only (usePullToRefresh).
  const pull = usePullToRefresh(query.refetch);

  const notifications = query.data?.notifications ?? [];
  const unreadCount = query.data?.unreadCount ?? 0;
  const sections = groupByDay(notifications);

  const handleRowPress = (notification: VenueNotification) => {
    hapticTap();

    // Optimistic mark-read fires immediately via onMutate in the mutation.
    if (!notification.read) {
      markRead.mutate({ ids: [notification.id] });
    }

    // Deep-link navigation.
    // By its type too: a collective notice opens the screen that answers it (CQ-10.5).
    const route = parseNotificationRoute(notification.href, notification.type);
    if (route?.type === 'calendar') {
      // Open the calendar tab on the notification's day (the screen reads ?date=).
      router.push(`/(app)/(tabs)/?date=${route.date}` as Href);
    } else if (route?.type === 'linked-venues' && isAdmin) {
      // Link activity → the native Linked Venues hub (admin-only). Non-admins
      // stay on the feed, which is the mobile home for this activity.
      router.push(
        (route.invitation
          ? `/linked-venues?invitation=${encodeURIComponent(route.invitation)}`
          : '/linked-venues') as Href,
      );
    } else if (route?.type === 'work-together' && isAdmin) {
      router.push('/work-together' as Href);
    } else if (route?.type === 'collective-area' && isAdmin) {
      // Curating the page, or a member's suggestions (2026-10-27) → Manage Collective, on every
      // venue's services when the link says so (the screen reads ?view=&venue=&filter=).
      const query = [
        route.view ? `view=${route.view}` : null,
        route.venue ? `venue=${encodeURIComponent(route.venue)}` : null,
        route.filter ? `filter=${route.filter}` : null,
        route.tab ? `tab=${route.tab}` : null,
      ].filter(Boolean);
      router.push(`/collective-area${query.length > 0 ? `?${query.join('&')}` : ''}` as Href);
    } else if (route?.type === 'services' && isAdmin) {
      // A member's suggestion in a bell stored before 2026-10-27 (N25) → Services, which sends a
      // host on to Manage Collective on that venue's suggestions, or, on a server without every
      // venue's services, opens "Add from another venue" on it as before.
      const query = route.addFrom
        ? `?add_from=${encodeURIComponent(route.addFrom)}${route.service ? `&service=${encodeURIComponent(route.service)}` : ''}`
        : '';
      router.push(`/manage/services${query}` as Href);
    } else if (route?.type === 'collectives' && isAdmin) {
      // An invitation to a collective → Venue collectives, where it is accepted or declined.
      router.push('/collectives' as Href);
    } else if (route?.type === 'booking-page' && isAdmin) {
      // The address question (N38) → the Booking page screen.
      router.push('/manage/booking-page' as Href);
    } else if (route?.type === 'client') {
      // One client (the erased-client notice, web 2026-11-15) → that client's screen.
      router.push(`/client/${encodeURIComponent(route.guestId)}` as Href);
    } else if (route?.type === 'availability') {
      // A collective calendar notice → Calendar Availability.
      router.push('/availability' as Href);
    } else if (route?.type === 'commission-splits' && isAdmin) {
      // A commission split notice → that split, or Commission splits on its businesses section.
      router.push(
        (route.splitId
          ? `/commission-splits/${encodeURIComponent(route.splitId)}`
          : '/commission-splits?section=businesses') as Href,
      );
    }
  };

  const handleMarkAllRead = () => {
    hapticSuccess();
    markRead.mutate(
      { all: true },
      {
        onError: () => {
          toast.error('Could not mark notifications as read. Please try again.');
        },
      },
    );
  };

  const renderItem = ({ item, index, section }: {
    item: VenueNotification;
    index: number;
    section: { data: VenueNotification[] };
  }) => {
    const isLast = index === section.data.length - 1;
    return (
      <NotificationRow
        notification={item}
        isLast={isLast}
        onPress={() => handleRowPress(item)}
      />
    );
  };

  const renderSectionHeader = ({ section }: { section: { label: string } }) => (
    <SectionHeader title={section.label} />
  );

  const renderSectionFooter = () => <View style={styles.sectionGap} />;

  // Injected as a list header — compact inline button matching web style.
  const listHeader = unreadCount > 0 ? (
    <View style={styles.listHeaderRow}>
      <Pressable
        onPress={handleMarkAllRead}
        disabled={markRead.isPending}
        accessibilityRole="button"
        accessibilityLabel={
          unreadCount === 1
            ? 'Mark 1 notification as read'
            : `Mark all ${unreadCount} notifications as read`
        }
        style={({ pressed }) => [styles.markAllButton, { opacity: pressed ? 0.6 : 1 }]}>
        <Text
          variant="label"
          style={{ color: markRead.isPending ? colors.textMuted : colors.brand }}>
          Mark all read
        </Text>
      </Pressable>
    </View>
  ) : null;

  // Email prefs section injected as list footer (admin only).
  const listFooter = isAdmin ? (
    <EmailPrefsSection />
  ) : (
    <View style={styles.footerSpacer} />
  );

  return (
    <View style={styles.fill}>
      {query.isLoading ? (
        <ListSkeleton />
      ) : query.isError ? (
        <View style={styles.stateWrap}>
          <ErrorState
            message={
              query.error instanceof ApiError ? query.error.message : 'Could not load notifications.'
            }
            onRetry={() => void query.refetch()}
          />
        </View>
      ) : notifications.length === 0 ? (
        <View style={styles.stateWrap}>
          {listHeader}
          <EmptyState
            illustration="inbox"
            title="No notifications"
            message="Activity from your linked businesses will appear here."
          />
          {isAdmin ? <EmailPrefsSection /> : null}
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          renderSectionHeader={renderSectionHeader}
          renderSectionFooter={renderSectionFooter}
          ListHeaderComponent={listHeader}
          ListFooterComponent={listFooter}
          contentContainerStyle={styles.content}
          stickySectionHeadersEnabled={false}
          refreshControl={
            <RefreshControl
              refreshing={pull.refreshing}
              onRefresh={pull.onRefresh}
              tintColor={colors.brand}
            />
          }
        />
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

/**
 * The bell (web booking-activity plan, BA2). Two tabs:
 * - "Bookings", the default: new bookings, cancellations and moves at this venue. Hidden when the
 *   server has no such route yet (an older web deploy answers 404).
 * - "Linked businesses": activity from linked businesses, shown only where the venue has some
 *   (`hasLinkedBusinessActivity`), and always when Bookings is hidden.
 * One tab means no tab bar. The More tab's unread badge still counts linked-business notices only:
 * the Bookings list has no read or unread state (BA4).
 */
export default function NotificationsScreen() {
  const router = useRouter();
  const query = useNotifications();
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  const linksQuery = useLinkedVenues({ enabled: isAdmin });

  const [kind, setKind] = useState<BookingActivityFilter>('all');
  const [mine, setMine] = useState(false);
  const activity = useBookingActivity({ kind, mine });

  const hasLinked = hasLinkedBusinessActivity({
    notificationCount: query.data?.notifications?.length ?? 0,
    unreadCount: query.data?.unreadCount ?? 0,
    hasLinks: query.data?.hasLinks,
    links: isAdmin ? linksQuery.data?.links : null,
  });
  const tabs = visibleNotificationTabs({ bookingsAvailable: !activity.unavailable, hasLinked });
  const [selectedTab, setSelectedTab] = useState<NotificationTab>('bookings');
  const tab: NotificationTab = tabs.includes(selectedTab) ? selectedTab : tabs[0];

  const openBooking = (bookingId: string) => {
    hapticTap();
    // The same screen a booking push opens (PendingPushRouteHandler).
    router.push(`/booking/${bookingId}` as Href);
  };

  return (
    <Screen scroll={false} padded={false}>
      <Stack.Screen options={{ headerShown: true, title: 'Notifications' }} />

      {tabs.length > 1 ? (
        <View style={styles.tabBar}>
          <Segmented
            options={tabs.map((value) => ({ value, label: NOTIFICATION_TAB_LABELS[value] }))}
            value={tab}
            onChange={setSelectedTab}
          />
        </View>
      ) : null}

      {tab === 'bookings' ? (
        <BookingActivityList
          activity={activity}
          kind={kind}
          onKindChange={setKind}
          mine={mine}
          onMineChange={setMine}
          onOpenBooking={openBooking}
        />
      ) : (
        <LinkedBusinessesList query={query} isAdmin={isAdmin} />
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  tabBar: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
  },
  content: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    gap: 0,
  },
  stateWrap: {
    flex: 1,
    padding: spacing.base,
  },
  // Row
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.base,
    minHeight: 44,
  },
  rowMarker: {
    width: 12,
    alignItems: 'center',
    paddingTop: 6,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  rowTitle: {
    flex: 1,
    minWidth: 0,
  },
  rowTime: {
    flexShrink: 0,
  },
  // Section header
  sectionHeader: {
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    marginTop: spacing.sm,
  },
  sectionGap: {
    height: spacing.xs,
  },
  // Mark-all row
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  markAllButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
  // Email prefs
  prefsContainer: {
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
  prefsSectionHeader: {
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  prefsSubtitle: {
    marginTop: 2,
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    minHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  prefLabel: {
    flex: 1,
    minWidth: 0,
  },
  prefLoading: {
    padding: spacing.base,
    alignItems: 'center',
  },
  prefsNote: {
    paddingHorizontal: spacing.xs,
  },
  footerSpacer: {
    height: spacing.xl,
  },
});
