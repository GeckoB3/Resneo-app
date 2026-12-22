/**
 * The front door to working with other businesses (web `/dashboard/work-together`; UX audit CO-6),
 * opened from the More tab: share one booking page, or just see each other's diaries. The words for
 * how it works (a collective, linked businesses) come after the choice, not before it.
 *
 * A server from before starting a shared page in one step sends the first choice to the list of
 * collectives, where one is created as before.
 */
import { Stack, useRouter, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';

import { InvitedNotSignedUp } from '@/components/linked/invitations/InvitedNotSignedUp';
import { LinkSetupSheet } from '@/components/linked/setup/LinkSetupSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Screen } from '@/components/ui/Screen';
import { ListSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { areaCollectiveWithFallback } from '@/lib/collective-area/fallback';
import { setupCopy } from '@/lib/linked/setup-copy';
import { useBusinessInvitations } from '@/lib/queries/useBusinessInvitations';
import { useCollectives } from '@/lib/queries/useCollectives';
import { useLinkedVenues } from '@/lib/queries/useLinkedVenues';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { MODAL_SWAP_DELAY_MS } from '@/lib/ui/modal-swap';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

const TITLE = setupCopy('together.navLabel');

export default function WorkTogetherScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  const links = useLinkedVenues({ enabled: isAdmin });
  const collectives = useCollectives({ enabled: isAdmin });
  const invitations = useBusinessInvitations({ enabled: isAdmin });
  const [linking, setLinking] = useState(false);
  const linkSent = useRef(false);

  if (!staffQuery.isLoading && !isAdmin) {
    return (
      <Screen>
        <Stack.Screen options={{ title: TITLE }} />
        <EmptyState
          title="Admins only"
          message="Business admins look after working with other businesses. Ask an admin at your business to set it up."
        />
      </Screen>
    );
  }
  if (staffQuery.isLoading || links.isLoading || collectives.isLoading) {
    return (
      <Screen padded={false}>
        <Stack.Screen options={{ title: TITLE }} />
        <ListSkeleton rows={3} />
      </Screen>
    );
  }
  if (links.isError || !links.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: TITLE }} />
        <ErrorState
          message={links.error instanceof ApiError ? links.error.message : 'Could not load this. Please check your connection.'}
          onRetry={() => void links.refetch()}
        />
      </Screen>
    );
  }

  const { eligibility, venue, outgoingPendingCount, maxOutgoingPending } = links.data;
  const notPossible = eligibility.canCreate ? null : (eligibility.reason ?? setupCopy('together.notPossible'));
  // The server refuses another link request, so the wizard could only end in a refusal.
  const linkLimit =
    outgoingPendingCount >= maxOutgoingPending ? setupCopy('setup.limit', { max: maxOutgoingPending }) : null;
  const entries = collectives.data?.collectives ?? [];
  const mine = areaCollectiveWithFallback([], entries);

  const refresh = () => {
    void links.refetch();
    void collectives.refetch();
    void invitations.refetch();
  };
  const leaveWizardFor = (href: string) => {
    setLinking(false);
    setTimeout(() => router.push(href as Href), MODAL_SWAP_DELAY_MS);
  };

  return (
    <Screen
      scroll
      padded={false}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={links.isRefetching} onRefresh={refresh} tintColor={colors.brand} />
      }
    >
      <Stack.Screen options={{ title: TITLE }} />
      <View style={styles.intro}>
        <Text variant="heading" accessibilityRole="header">
          {setupCopy('together.title')}
        </Text>
        <Text variant="body" tone="secondary">
          {setupCopy('together.subtitle')}
        </Text>
      </View>

      {mine ? (
        <Card style={styles.card} testID="already-together">
          <Text variant="body">{setupCopy('app.together.already', { collective: mine.name })}</Text>
          <Button
            label={setupCopy('together.done.manage')}
            fullWidth
            onPress={() => router.push('/collective-area' as Href)}
          />
        </Card>
      ) : (
        <>
          {notPossible ? (
            <View style={[styles.notice, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
              <Text variant="bodySmall">{notPossible}</Text>
            </View>
          ) : null}
          <Card style={styles.card}>
            <Text variant="subheading" accessibilityRole="header">
              {setupCopy('together.page.title')}
            </Text>
            <Text variant="bodySmall" tone="secondary">
              {setupCopy('together.page.body')}
            </Text>
            <Button
              label={setupCopy('together.page.cta')}
              fullWidth
              disabled={notPossible !== null}
              loading={invitations.isLoading}
              onPress={() => router.push((invitations.data?.missing ? '/collectives' : '/work-together/start') as Href)}
            />
          </Card>
          <Card style={styles.card}>
            <Text variant="subheading" accessibilityRole="header">
              {setupCopy('together.diaries.title')}
            </Text>
            <Text variant="bodySmall" tone="secondary">
              {setupCopy('together.diaries.body')}
            </Text>
            <Button
              label={setupCopy('together.diaries.cta')}
              variant="secondary"
              fullWidth
              disabled={notPossible !== null || linkLimit !== null}
              onPress={() => {
                linkSent.current = false;
                setLinking(true);
              }}
            />
            {linkLimit && !notPossible ? (
              <Text variant="caption" tone="muted">
                {linkLimit}
              </Text>
            ) : null}
          </Card>
        </>
      )}

      <InvitedNotSignedUp show="all" />

      {/* Invitations to answer, and what is left to look over after a collective ends. */}
      {entries.length > 0 ? (
        <Button
          label={setupCopy('app.together.collectives')}
          variant="ghost"
          fullWidth
          onPress={() => router.push('/collectives' as Href)}
        />
      ) : null}

      <LinkSetupSheet
        visible={linking}
        venueName={venue.name}
        venueSlug={venue.slug}
        onSent={() => {
          linkSent.current = true;
        }}
        onClose={() => {
          if (linkSent.current) leaveWizardFor('/linked-venues');
          else setLinking(false);
        }}
        onReviewRequest={(linkId) => leaveWizardFor(`/linked-venues?review=${encodeURIComponent(linkId)}`)}
        onEditPermissions={(linkId) => leaveWizardFor(`/linked-venues/${linkId}`)}
      />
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
  intro: { gap: spacing.xs },
  card: { gap: spacing.md },
  notice: { borderWidth: 1, borderRadius: radius.card, padding: spacing.base },
});
