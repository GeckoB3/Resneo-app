/**
 * Shared client lists on a client's screen (web `SharedClientLine` / `AcrossTheCollective`; plan
 * §1A.2 step 5, mockup board 5): one quiet line under the name, "Also a client of Light 16", and a
 * collapsed Across the collective card with each sharing venue's visits, last visit, no-shows and
 * services had, read live. A copy kept after sharing ended reads "Shared while in X until date".
 * Owners and admins can say "Not the same person" on their own record.
 *
 * Collective visits plan (web Docs/collective-visits-and-upcoming-plan.md): each business's line
 * counts the visits that happened there in ResNeo, with imported history once on its own line
 * (§3.5), and the person's upcoming visits at the other businesses are listed (§4.1), opening
 * where the link lets this person open them on the diary. Same words as the web.
 */
import { format, parseISO } from 'date-fns';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PressableScale } from '@/components/ui/PressableScale';
import { CollapsibleCard } from '@/components/ui/CollapsibleCard';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { clientSharingCopy } from '@/lib/collective-area/client-sharing-copy';
import { formatVenueList } from '@/lib/collective-area/copy';
import { formatNextBookingSummary } from '@/lib/guests/contact-formatting';
import { useSeparateSharedGuest, useSharedGuest } from '@/lib/queries/useClientSharing';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';
import type { SharedGuestResponse, SharedUpcomingBooking } from '@/types/client-sharing';

/** "12 Nov 2025": always with the year, as the web reads it (a last visit can be years ago). */
function shortDate(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return format(parseISO(iso), 'd MMM yyyy');
  } catch {
    return iso;
  }
}

/**
 * The line under the name, or null: "Also a client of …" while other venues share this client,
 * else "Shared while in … until …" for a copy kept after sharing ended.
 */
export function sharedClientLine(shared: SharedGuestResponse | undefined): string | null {
  if (!shared) return null;
  if (shared.alsoAt.length > 0) {
    return clientSharingCopy('cs.contact.alsoAt', { venues: formatVenueList(shared.alsoAt.map((v) => v.name)) });
  }
  if (shared.sharedUntil) {
    return clientSharingCopy('cs.contact.sharedUntil', {
      collective: shared.sharedUntil.collectiveName,
      date: shortDate(shared.sharedUntil.date),
    });
  }
  return null;
}

export function SharedClientLine({ guestId }: { guestId: string }) {
  const shared = useSharedGuest(guestId);
  const line = sharedClientLine(shared.data);
  if (!line) return null;
  return (
    <Text variant="caption" tone="muted" numberOfLines={2}>
      {line}
    </Text>
  );
}

export function AcrossTheCollectiveCard({ guestId }: { guestId: string }) {
  const toast = useToast();
  const shared = useSharedGuest(guestId);
  const separate = useSeparateSharedGuest(guestId);
  const [asking, setAsking] = useState(false);
  const data = shared.data;
  if (!data || data.across.length === 0) return null;

  return (
    <CollapsibleCard title={clientSharingCopy('cs.contact.across')}>
      <View style={styles.list}>
        {data.across.map((v) => {
          const parts = [
            v.visits === 1
              ? clientSharingCopy('cs.contact.acrossVisitOne')
              : v.visits > 0
                ? clientSharingCopy('cs.contact.acrossVisits', { count: v.visits })
                : clientSharingCopy('cs.contact.acrossNever'),
            v.lastVisit ? clientSharingCopy('cs.contact.acrossLast', { date: shortDate(v.lastVisit) }) : null,
            v.noShows === 1
              ? clientSharingCopy('cs.contact.acrossNoShowOne')
              : v.noShows > 1
                ? clientSharingCopy('cs.contact.acrossNoShows', { count: v.noShows })
                : null,
          ].filter(Boolean);
          return (
            <View key={v.venueId} style={styles.venue}>
              <Text variant="label">{v.name}</Text>
              <Text variant="bodySmall">{parts.join(' · ')}</Text>
              {v.services.length > 0 ? (
                <Text variant="caption" tone="secondary">
                  {clientSharingCopy('cs.contact.acrossServices', { services: v.services.join(', ') })}
                </Text>
              ) : null}
            </View>
          );
        })}
        {data.importedHistory && data.importedHistory.visits > 0 ? (
          <Text variant="bodySmall" tone="secondary" testID="shared-imported-history">
            {importedHistoryText(data.importedHistory)}
          </Text>
        ) : null}
        {data.canSeparate ? (
          <Button
            label={clientSharingCopy('cs.contact.different')}
            variant="secondary"
            size="sm"
            style={styles.separate}
            onPress={() => setAsking(true)}
          />
        ) : null}
      </View>
      <ConfirmSheet
        visible={asking}
        title={clientSharingCopy('cs.contact.different')}
        message={clientSharingCopy('cs.contact.differentHelp', {
          venues: formatVenueList(data.alsoAt.map((v) => v.name)),
        })}
        confirmLabel={clientSharingCopy('cs.contact.different')}
        destructive={false}
        loading={separate.isPending}
        onClose={() => setAsking(false)}
        onConfirm={() =>
          separate.mutate(undefined, {
            onSuccess: () => {
              setAsking(false);
              toast.success(clientSharingCopy('cs.contact.separated'));
            },
            onError: (err) =>
              toast.error(err instanceof ApiError ? err.message : clientSharingCopy('cs.error.generic')),
          })
        }
      />
    </CollapsibleCard>
  );
}

/** "Before ResNeo: 2 visits, imported": imported history, counted once (plan §3.5). */
export function importedHistoryText(h: { visits: number; sources: number }): string {
  if (h.sources > 1) return clientSharingCopy('cs.contact.importedVisitsFrom', { count: h.visits, sources: h.sources });
  return h.visits === 1
    ? clientSharingCopy('cs.contact.importedVisitOne')
    : clientSharingCopy('cs.contact.importedVisits', { count: h.visits });
}

const CARD_STATE_KEY = {
  waiting: 'cs.contact.cardWaiting',
  protected: 'cs.contact.cardProtected',
  not_needed: 'cs.contact.cardNotNeeded',
  charged: 'cs.contact.cardCharged',
} as const;

/** The line's second row: business, with whom, card state. */
export function upcomingDetail(u: SharedUpcomingBooking): string {
  return [
    u.venueName,
    u.calendarName ? clientSharingCopy('cs.contact.upcomingWith', { name: u.calendarName }) : null,
    u.cardState ? clientSharingCopy(CARD_STATE_KEY[u.cardState]) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * The soonest of this business's next visit and the others', for the Next visit tile (V3): a
 * partner's reads "Wed 17 Feb 16:00 at Beauty By Steph".
 */
export function nextVisitAcross(
  own: { date: string | null | undefined; time: string | null | undefined },
  upcoming: readonly SharedUpcomingBooking[] | undefined,
  today?: string,
): string | null {
  const first = upcoming?.[0];
  const ownKey = own.date ? `${own.date} ${(own.time ?? '').slice(0, 5)}` : null;
  const partnerKey = first ? `${first.date} ${first.time ?? ''}` : null;
  if (first && partnerKey && (!ownKey || partnerKey < ownKey)) {
    const when = formatNextBookingSummary(first.date, first.time, today);
    return when ? clientSharingCopy('cs.contact.nextAt', { when, venue: first.venueName }) : null;
  }
  return formatNextBookingSummary(own.date, own.time, today);
}

/**
 * Upcoming at other businesses (web `SharedUpcoming`), after this business's own bookings. Shown only
 * when there is something to show; a line opens the booking where the link allows it.
 */
export function SharedUpcomingCard({
  guestId,
  onOpen,
  today,
}: {
  guestId: string;
  onOpen: (u: SharedUpcomingBooking) => void;
  today?: string;
}) {
  const shared = useSharedGuest(guestId);
  const upcoming = shared.data?.upcoming ?? [];
  if (upcoming.length === 0) return null;
  const more = shared.data?.upcomingMore ?? 0;
  return (
    <Card testID="shared-upcoming">
      <Text variant="label" accessibilityRole="header">
        {clientSharingCopy('cs.contact.upcoming')}
      </Text>
      <View style={styles.upcomingList}>
        {upcoming.map((u) => {
          const when = formatNextBookingSummary(u.date, u.time, today) ?? u.date;
          const title = u.services.length > 0 ? `${when} · ${u.services.join(', ')}` : when;
          const detail = upcomingDetail(u);
          const body = (
            <View style={styles.upcomingRow}>
              <Text variant="bodyMedium">{title}</Text>
              <Text variant="caption" tone="secondary">
                {detail}
              </Text>
            </View>
          );
          return u.canOpen ? (
            <PressableScale
              key={`${u.venueId}-${u.bookingId}`}
              onPress={() => onOpen(u)}
              accessibilityRole="button"
              accessibilityLabel={`${title}. ${detail}`}>
              {body}
            </PressableScale>
          ) : (
            <View key={`${u.venueId}-${u.bookingId}`}>{body}</View>
          );
        })}
      </View>
      {more > 0 ? (
        <Text variant="caption" tone="muted">
          {more === 1
            ? clientSharingCopy('cs.contact.upcomingMoreOne')
            : clientSharingCopy('cs.contact.upcomingMore', { count: more })}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  upcomingList: { gap: spacing.sm, marginVertical: spacing.sm },
  upcomingRow: { gap: spacing.xxs, minHeight: 44, justifyContent: 'center' },
  list: { gap: spacing.md },
  venue: { gap: spacing.xxs },
  separate: { alignSelf: 'flex-start' },
});
