import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { AcceptInviteSheet } from '@/components/linked/AcceptInviteSheet';
import { LinkedNotificationPrefsCard } from '@/components/linked/LinkedNotificationPrefsCard';
import { InvitedNotSignedUp } from '@/components/linked/invitations/InvitedNotSignedUp';
import { OpenInvitationSheet } from '@/components/linked/invitations/OpenInvitationSheet';
import { InviteLinkSheet } from '@/components/linked/InviteLinkSheet';
import { LinkSetupSheet } from '@/components/linked/setup/LinkSetupSheet';
import { ReviewLinkRequestSheet } from '@/components/linked/setup/ReviewLinkRequestSheet';
import { LinkStatusBadge } from '@/components/linked/LinkStatusBadge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Dot } from '@/components/ui/Dot';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { ListSkeleton } from '@/components/ui/Skeletons';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { collectiveHoldShort } from '@/lib/linked/collective-hold';
import { summariseGrant } from '@/lib/linked/grants';
import { setupCopy } from '@/lib/linked/setup-copy';
import { pastLinkLine } from '@/lib/linked/linkStatus';
import { useLinkedVenues, useMyCalendars, useRespondLink } from '@/lib/queries/useLinkedVenues';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { MODAL_SWAP_DELAY_MS } from '@/lib/ui/modal-swap';
import { useToast } from '@/providers/ToastProvider';
import { spacing, radius } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import {
  LINK_COUNT_SOFT_WARNING,
  PAST_LINK_STATUSES,
  type AccountLinkView,
} from '@/types/linked-venues';

// ---------------------------------------------------------------------------
// Row
// ---------------------------------------------------------------------------

function LinkRow({
  title,
  subtitle,
  note,
  status,
  isFirst,
  onPress,
}: {
  title: string;
  subtitle?: string;
  /** A second line, e.g. "Holds {collective} together" (CQ-01). */
  note?: string | null;
  status?: AccountLinkView['status'];
  isFirst: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={title}>
      <View
        style={[
          styles.row,
          !isFirst && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
        ]}>
        <View style={styles.rowBody}>
          <Text variant="bodyMedium" numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            // Two lines: an access summary or a Past reason with its date wraps (CQ-07, A8-21).
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
          {note ? (
            <Text variant="caption" color={colors.warning} numberOfLines={2}>
              {note}
            </Text>
          ) : null}
        </View>
        <View style={styles.rowTrailing}>
          {status ? <LinkStatusBadge status={status} /> : null}
          <SymbolView
            name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
            tintColor={colors.textMuted}
            size={14}
          />
        </View>
      </View>
    </PressableScale>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="overline" tone="muted" style={styles.sectionTitle}>
        {title}
      </Text>
      <Card padded={false}>{children}</Card>
    </View>
  );
}

/**
 * First-run explainer for the zero-links empty state (web §19.6 parity). Replaces
 * the plain EmptyState with the web card's three data-sharing bullets so a new
 * admin understands the model before sending a request. Copy is ported verbatim
 * from the web card. No dismiss-persistence — it only shows while there are zero
 * links (so it self-hides as soon as the first link exists).
 */
function OnboardingExplainer() {
  const { colors } = useTheme();
  const bullets = [
    'You stay the sole owner of your bookings and clients: linking shares access, never data.',
    'You choose, per direction, what each business can see and do, down to specific calendars.',
    'Either business can reduce access or unlink at any time; nothing is shared after that.',
  ];
  return (
    <Card style={styles.explainer}>
      <View style={styles.explainerHead}>
        <View style={[styles.explainerIcon, { backgroundColor: colors.brandSubtle }]}>
          <SymbolView
            name={{ ios: 'link', android: 'link', web: 'link' }}
            tintColor={colors.brand}
            size={22}
          />
        </View>
        <Text variant="subheading" style={styles.flex1}>
          Work alongside another business
        </Text>
      </View>
      <Text variant="bodySmall" tone="secondary">
        Linking lets two businesses see each other’s calendars and (if you choose) manage each other’s
        bookings. Ideal for chair-rental, co-located practitioners or a shared brand.
      </Text>
      <View style={styles.bullets}>
        {bullets.map((b) => (
          <View key={b} style={styles.bulletRow}>
            <Dot color={colors.brand} size={6} style={styles.bulletDot} />
            <Text variant="bodySmall" tone="secondary" style={styles.flex1}>
              {b}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export default function LinkedVenuesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const toast = useToast();
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';

  const query = useLinkedVenues();
  const respond = useRespondLink();
  const calendarsQuery = useMyCalendars();
  const myCalendars = calendarsQuery.data?.calendars ?? [];

  const [reviewLink, setReviewLink] = useState<AccountLinkView | null>(null);
  const [cancelLink, setCancelLink] = useState<AccountLinkView | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [acceptOpen, setAcceptOpen] = useState(false);
  // Token to seed the verify sheet with: the deep-link token on auto-open, null
  // for a manual paste. Captured into state so a lingering `?invite=` param can't
  // re-seed a later manual open.
  const [acceptToken, setAcceptToken] = useState<string | null>(null);
  const [invitePrefill, setInvitePrefill] = useState<{ slug: string; name: string } | null>(null);

  // Receiving end of an invite: a deep link (`/linked-venues?invite=<token>`)
  // opens the verify sheet once; manual paste opens it from the entry prompt.
  const params = useLocalSearchParams<{ invite?: string; review?: string; invitation?: string }>();
  const inviteParam = typeof params.invite === 'string' ? params.invite : null;
  const inviteHandledRef = useRef(false);
  useEffect(() => {
    if (inviteParam && !inviteHandledRef.current) {
      inviteHandledRef.current = true;
      setInvitePrefill(null);
      setAcceptToken(inviteParam);
      setAcceptOpen(true);
    }
  }, [inviteParam]);
  // An invitation this business was sent (CO-2): from the banner (`/linked-venues?invitation=<token>`),
  // or pasted under "Have an invite link?". Taken once, so closing it does not bring it back.
  const invitationParam = typeof params.invitation === 'string' ? params.invitation : null;
  const [invitationToken, setInvitationToken] = useState<string | null>(null);
  const [invitationTaken, setInvitationTaken] = useState<string | null>(null);
  if (invitationParam && invitationParam !== invitationTaken) {
    setInvitationTaken(invitationParam);
    setInvitationToken(invitationParam);
  }
  // The banner's "Review request" (`/linked-venues?review=<linkId>`, web plan §4) opens the
  // review sheet once the list has that request. Captured once, so a later refresh of the
  // list does not reopen a request that has been answered.
  const reviewParam = typeof params.review === 'string' ? params.review : null;
  const reviewHandledRef = useRef(false);

  const links = useMemo<AccountLinkView[]>(() => query.data?.links ?? [], [query.data?.links]);
  const maxOutgoing = query.data?.maxOutgoingPending ?? 10;
  // The most requests a venue can have waiting: the server refuses another, so nothing opens (CQ-17.3).
  const atRequestLimit = (query.data?.outgoingPendingCount ?? 0) >= maxOutgoing;

  // A verified invite resolves to a venue → open the request editor pre-filled.
  const handleInviteVerified = (venue: { slug: string; name: string }) => {
    setAcceptOpen(false);
    // At the limit the wizard could only end in a refusal, so say so now (CQ-17.3).
    if (atRequestLimit) {
      toast.error(setupCopy('setup.limit', { max: maxOutgoing }));
      return;
    }
    setInvitePrefill(venue);
    setSendOpen(true);
  };

  // One sheet at a time: the paste sheet slides away first.
  const handleInvitationPasted = (token: string) => {
    setAcceptOpen(false);
    setTimeout(() => setInvitationToken(token), MODAL_SWAP_DELAY_MS);
  };

  const closeWizard = () => {
    setSendOpen(false);
    setInvitePrefill(null);
  };

  // The wizard's "Review their request" (CQ-17.6): the same review target as `?review=`. A request
  // that arrived after this list was read is fetched first; one withdrawn meanwhile is gone.
  const handleReviewRequest = async (linkId: string) => {
    closeWizard();
    setInvitationToken(null);
    const isRequest = (l: AccountLinkView) => l.id === linkId && l.status === 'pending' && !l.initiatedByMe;
    const match = links.find(isRequest) ?? (await query.refetch()).data?.links.find(isRequest);
    if (!match) {
      toast.error('That request is no longer waiting.');
      return;
    }
    setTimeout(() => setReviewLink(match), MODAL_SWAP_DELAY_MS);
  };
  /** The collective invitation riding on a pending request, by link id (web plan L11). */
  const proposedCollectives = query.data?.proposedCollectives ?? {};
  /** Each active link that holds this venue's collective together (CQ-01). */
  const collectiveHolds = query.data?.collectiveHolds ?? {};
  const myVenue = query.data?.venue ?? null;

  useEffect(() => {
    if (!reviewParam || reviewHandledRef.current) return;
    const match = links.find((l) => l.id === reviewParam && l.status === 'pending' && !l.initiatedByMe);
    if (!match) return;
    reviewHandledRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReviewLink(match);
  }, [reviewParam, links]);

  const { incoming, sent, active, past } = useMemo(() => {
    return {
      incoming: links.filter((l) => l.status === 'pending' && !l.initiatedByMe),
      sent: links.filter((l) => l.status === 'pending' && l.initiatedByMe),
      active: links.filter((l) => l.status === 'accepted' || l.status === 'suspended'),
      past: links.filter((l) => PAST_LINK_STATUSES.includes(l.status)),
    };
  }, [links]);

  const liveCount = incoming.length + sent.length + active.length;
  const respondingTo = respond.isPending ? respond.variables?.linkId : undefined;

  const handleCancel = () => {
    if (!cancelLink) return;
    respond.mutate(
      { linkId: cancelLink.id, action: 'cancel' },
      {
        onSuccess: () => {
          toast.success('Request cancelled.');
          setCancelLink(null);
        },
        onError: (err) =>
          toast.error(err instanceof ApiError ? err.message : 'Could not cancel the request.'),
      },
    );
  };

  // --- gates -----------------------------------------------------------------

  if (!staffQuery.isLoading && !isAdmin) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Linked businesses' }} />
        <EmptyState
          title="Admins only"
          message="Linked businesses are managed by business admins. Ask an admin at your business to set up links."
        />
      </Screen>
    );
  }

  if (query.isLoading || staffQuery.isLoading) {
    return (
      <Screen padded={false}>
        <Stack.Screen options={{ title: 'Linked businesses' }} />
        <ListSkeleton rows={5} />
      </Screen>
    );
  }

  if (query.isError) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Linked businesses' }} />
        <ErrorState
          message={
            query.error instanceof ApiError ? query.error.message : 'Could not load linked businesses.'
          }
          onRetry={() => void query.refetch()}
        />
      </Screen>
    );
  }

  const eligibility = query.data?.eligibility;
  if (eligibility && !eligibility.feature) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Linked businesses' }} />
        <EmptyState
          title="Not available on this plan"
          message={eligibility.reason ?? 'Linked businesses is available to appointments-family businesses only.'}
        />
      </Screen>
    );
  }

  const canCreate = eligibility?.canCreate ?? false;
  const eligibilityHint = !canCreate ? eligibility?.reason ?? null : null;

  // Shared across the empty + populated layouts so the invite flow behaves
  // identically in both. `prefill` is set when arriving from a verified invite.
  const invitePrompt = canCreate && !atRequestLimit ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Have an invite link?"
      hitSlop={8}
      onPress={() => {
        setInvitePrefill(null);
        setAcceptToken(null);
        setAcceptOpen(true);
      }}
      style={({ pressed }) => [styles.invitePrompt, pressed ? styles.pressed : null]}>
      <Text variant="label" tone="brand">
        Have an invite link?
      </Text>
    </Pressable>
  ) : null;

  const sendSheet = (
    <LinkSetupSheet
      visible={sendOpen}
      prefill={invitePrefill}
      venueName={myVenue?.name ?? 'Your business'}
      venueSlug={myVenue?.slug ?? null}
      onClose={closeWizard}
      onReviewRequest={(linkId) => void handleReviewRequest(linkId)}
      onEditPermissions={(linkId) => {
        closeWizard();
        router.push(`/linked-venues/${linkId}` as Href);
      }}
    />
  );
  const limitLine = atRequestLimit ? (
    <Text variant="caption" tone="muted">
      {setupCopy('setup.limit', { max: maxOutgoing })}
    </Text>
  ) : null;
  const getInviteSheet = (
    <InviteLinkSheet visible={inviteOpen} onClose={() => setInviteOpen(false)} />
  );
  const acceptInviteSheet = (
    <AcceptInviteSheet
      visible={acceptOpen}
      initialToken={acceptToken}
      onClose={() => setAcceptOpen(false)}
      onVerified={handleInviteVerified}
      onInvitation={handleInvitationPasted}
    />
  );
  const openInvitationSheet = invitationToken ? (
    <OpenInvitationSheet
      key={invitationToken}
      token={invitationToken}
      venueName={myVenue?.name ?? 'Your business'}
      venueSlug={myVenue?.slug ?? null}
      onDone={() => setInvitationToken(null)}
      onReviewRequest={(linkId) => void handleReviewRequest(linkId)}
      onOpenLink={(linkId) => {
        setInvitationToken(null);
        if (linkId) router.push(`/linked-venues/${linkId}` as Href);
      }}
    />
  ) : null;

  if (links.length === 0) {
    return (
      <Screen scroll padded={false} contentContainerStyle={styles.emptyContent}>
        <Stack.Screen options={{ title: 'Linked businesses' }} />
        <OnboardingExplainer />
        <View style={styles.emptyActions}>
          {eligibilityHint ? (
            <View
              style={[styles.notice, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
              <Text variant="caption" color={colors.warning}>
                {eligibilityHint}
              </Text>
            </View>
          ) : null}
          <Button
            label={setupCopy('setup.button')}
            fullWidth
            disabled={!canCreate || atRequestLimit}
            onPress={() => setSendOpen(true)}
          />
          {limitLine}
          <Button
            label="Get invite link"
            variant="secondary"
            fullWidth
            disabled={!canCreate}
            onPress={() => setInviteOpen(true)}
          />
          {invitePrompt}
        </View>
        <InvitedNotSignedUp show="all" />

        {sendSheet}
        {getInviteSheet}
        {acceptInviteSheet}
        {openInvitationSheet}
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      padded={false}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching}
          onRefresh={() => void query.refetch()}
          tintColor={colors.brand}
        />
      }>
      <Stack.Screen options={{ title: 'Linked businesses' }} />

      <View style={styles.entryActions}>
        <Button
          label={setupCopy('setup.button')}
          style={styles.flex1}
          disabled={!canCreate || atRequestLimit}
          onPress={() => setSendOpen(true)}
        />
        <Button
          label="Get invite link"
          variant="secondary"
          style={styles.flex1}
          disabled={!canCreate}
          onPress={() => setInviteOpen(true)}
        />
      </View>

      {limitLine}

      {invitePrompt}

      {eligibilityHint ? (
        <View style={[styles.notice, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
          <Text variant="caption" color={colors.warning}>
            {eligibilityHint}
          </Text>
        </View>
      ) : null}

      {liveCount >= LINK_COUNT_SOFT_WARNING ? (
        <View style={[styles.notice, { backgroundColor: colors.infoSurface, borderColor: colors.info }]}>
          <Text variant="caption" color={colors.info}>
            {`You have ${liveCount} active or pending links. We suggest keeping fewer than ${LINK_COUNT_SOFT_WARNING} for easier management.`}
          </Text>
        </View>
      ) : null}

      {incoming.length > 0 ? (
        <Section title="Incoming requests">
          {incoming.map((link, i) => (
            <LinkRow
              key={link.id}
              isFirst={i === 0}
              title={link.otherVenue.name}
              subtitle={
                proposedCollectives[link.id]
                  ? // A collective already running is joined, not started (banner.requestJoin, 2026-10-28).
                    proposedCollectives[link.id]!.live
                    ? `Wants to link with your business so you can join ${proposedCollectives[link.id]!.name}, its shared booking page`
                    : `Wants to link with your business and start ${proposedCollectives[link.id]!.name}, a shared booking page`
                  : 'Wants to link with your business'
              }
              status={link.status}
              onPress={() => setReviewLink(link)}
            />
          ))}
        </Section>
      ) : null}

      {active.length > 0 ? (
        <Section title="Active">
          {active.map((link, i) => (
            <LinkRow
              key={link.id}
              isFirst={i === 0}
              title={link.otherVenue.name}
              subtitle={summariseGrant(link.iCan)}
              note={collectiveHolds[link.id] ? collectiveHoldShort(collectiveHolds[link.id]!) : null}
              status={link.status}
              onPress={() => router.push(`/linked-venues/${link.id}` as Href)}
            />
          ))}
        </Section>
      ) : null}

      {sent.length > 0 ? (
        <Section title={`Sent by you (${sent.length}/${maxOutgoing})`}>
          {sent.map((link, i) => (
            <LinkRow
              key={link.id}
              isFirst={i === 0}
              title={link.otherVenue.name}
              subtitle={
                proposedCollectives[link.id]
                  ? // A collective already running: the venue joins it, with no "Continue setup" to wait for.
                    `${setupCopy(proposedCollectives[link.id]!.live ? 'la.sent.collectiveJoin' : 'la.sent.collective', { venue: link.otherVenue.name, collective: proposedCollectives[link.id]!.name })} Tap to cancel.`
                  : 'Sent, awaiting their response. Tap to cancel.'
              }
              status={link.status}
              onPress={() => setCancelLink(link)}
            />
          ))}
        </Section>
      ) : null}

      <InvitedNotSignedUp show="all" />

      {past.length > 0 ? (
        <Section title="Past">
          {past.map((link, i) => (
            <LinkRow
              key={link.id}
              isFirst={i === 0}
              title={link.otherVenue.name}
              subtitle={pastLinkLine(link)}
              status={link.status}
              onPress={() => router.push(`/linked-venues/${link.id}` as Href)}
            />
          ))}
        </Section>
      ) : null}

      <LinkedNotificationPrefsCard />

      <ReviewLinkRequestSheet
        link={reviewLink}
        visible={reviewLink !== null}
        venueName={myVenue?.name ?? 'Your business'}
        myCalendars={myCalendars}
        collective={reviewLink ? (proposedCollectives[reviewLink.id] ?? null) : null}
        inviteOnAccept={reviewLink ? (query.data?.inviteOnAccept?.[reviewLink.id] ?? null) : null}
        onChangeLink={(linkId) => {
          setReviewLink(null);
          router.push(`/linked-venues/${linkId}` as Href);
        }}
        onClose={() => setReviewLink(null)}
        // Already on Linked venues: closing the sheet shows the link to change.
        onOpenLinked={() => setReviewLink(null)}
      />

      <ConfirmSheet
        visible={cancelLink !== null}
        title={cancelLink ? `Cancel request to ${cancelLink.otherVenue.name}?` : 'Cancel request?'}
        message="The pending link request will be withdrawn. You can send a new one later."
        confirmLabel="Cancel request"
        cancelLabel="Keep request"
        destructive
        loading={respondingTo === cancelLink?.id}
        onConfirm={handleCancel}
        onClose={() => setCancelLink(null)}
      />

      {sendSheet}
      {getInviteSheet}
      {acceptInviteSheet}
      {openInvitationSheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: spacing['3xl'],
    gap: spacing.lg,
  },
  section: {
    gap: spacing.xs,
  },
  sectionTitle: {
    marginLeft: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.base,
    minHeight: 56,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  notice: {
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.base,
  },
  entryActions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  emptyContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: spacing['3xl'],
    gap: spacing.lg,
  },
  emptyActions: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  explainer: {
    gap: spacing.md,
  },
  explainerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  explainerIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bullets: {
    gap: spacing.sm,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  bulletDot: {
    marginTop: 6,
  },
  flex1: {
    flex: 1,
  },
  invitePrompt: {
    alignSelf: 'center',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.base,
  },
  pressed: {
    opacity: 0.6,
  },
});
