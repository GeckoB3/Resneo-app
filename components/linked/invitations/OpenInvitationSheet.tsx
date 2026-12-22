import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { JoinCollectiveSheet } from '@/components/linked/setup/JoinCollectiveSheet';
import { LinkSetupSheet } from '@/components/linked/setup/LinkSetupSheet';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { setupCopy } from '@/lib/linked/setup-copy';
import { useDeclineInvitation, useOpenInvitation, useTakeUpInvitation } from '@/lib/queries/useBusinessInvitations';
import { MODAL_SWAP_DELAY_MS } from '@/lib/ui/modal-swap';
import { radius, spacing } from '@/theme/index';
import { collectiveInvitedTo } from '@/lib/linked/invitation-copy';
import { useTheme } from '@/theme/useTheme';

/** Asking again could work: the connection or the server, rather than the invitation itself. */
function worthAnotherTry(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return error.status === 0 || error.status === 429 || error.status >= 500;
}

type Stage = { at: 'invitation' } | { at: 'join'; collectiveId: string } | { at: 'link' };

/**
 * An invitation this business was sent (web `OpenInvitation`; UX audit CO-2): who sent it, to what,
 * and for which business. Continue goes on to the ordinary Join, with its own two ticks, or, for an
 * invitation to link, to the ordinary link request. Nothing changes until one of those is agreed.
 *
 * Mount it with a token and take it away on `onDone`. One sheet at a time, with a gap between them:
 * iOS drops a sheet opened over one that is still closing.
 */
export function OpenInvitationSheet({
  token,
  venueName,
  venueSlug,
  onDone,
  onOpenLink,
  onReviewRequest,
}: {
  token: string;
  venueName: string;
  venueSlug: string | null;
  onDone: () => void;
  /** Close this and open one link, where its access is changed; with no id, Linked businesses. */
  onOpenLink: (linkId: string | null) => void;
  /** They have already asked this business: close this and review their request. */
  onReviewRequest: (linkId: string) => void;
}) {
  const { colors } = useTheme();
  const invitation = useOpenInvitation(token);
  const takeUp = useTakeUpInvitation();
  const decline = useDeclineInvitation();
  const [stage, setStage] = useState<Stage>({ at: 'invitation' });
  /** Between two sheets: the first has been told to close, and the next is not up yet. */
  const [swapping, setSwapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const goTo = (next: Stage) => {
    setSwapping(true);
    setStage(next);
    timer.current = setTimeout(() => setSwapping(false), MODAL_SWAP_DELAY_MS);
  };

  const preview = invitation.data ?? null;
  // Taken up already, on another day or another device: straight to the join it is waiting on.
  const waiting = preview?.status === 'answered' ? (preview.collective?.id ?? null) : null;
  const straightOn = useRef(false);
  useEffect(() => {
    if (!waiting || straightOn.current) return;
    straightOn.current = true;
    goTo({ at: 'join', collectiveId: waiting });
  }, [waiting]);

  const hostSlug = preview?.host_slug;
  const hostName = preview?.host_name;
  // One object for as long as it names the same business: a new one starts the link request again.
  const prefill = useMemo(() => (hostSlug && hostName ? { slug: hostSlug, name: hostName } : null), [hostSlug, hostName]);

  const busy = takeUp.isPending || decline.isPending;
  const words = preview
    ? { host: preview.host_name, collective: preview.collective?.name ?? '', venue: preview.venue_name }
    : null;
  const blocked = preview?.status === 'blocked';
  const loadError =
    !preview && invitation.isError
      ? invitation.error instanceof ApiError
        ? invitation.error.message
        : setupCopy('businessInvite.join.failed')
      : null;
  const shownError = error ?? loadError;

  const carryOn = () => {
    if (!preview || busy) return;
    // An invitation to link is used up by the request itself, so walking away from it loses nothing.
    if (preview.kind === 'link') {
      goTo({ at: 'link' });
      return;
    }
    setError(null);
    takeUp.mutate(token, {
      onSuccess: (taken) => {
        // Only a link comes back without a collective to join, and that was dealt with above.
        if (taken.next !== 'join') return;
        straightOn.current = true;
        goTo({ at: 'join', collectiveId: taken.collective_id });
      },
      onError: (err) => setError(err instanceof ApiError ? err.message : setupCopy('businessInvite.join.failed')),
    });
  };

  const sayNo = () => {
    setError(null);
    decline.mutate(token, {
      onSuccess: onDone,
      onError: () => setError(setupCopy('businessInvite.join.noFailed')),
    });
  };

  return (
    <>
      <Sheet
        visible={stage.at === 'invitation'}
        onClose={() => {
          if (!busy) onDone();
        }}
        maxHeight="85%"
      >
        <ScrollView contentContainerStyle={styles.body} testID="open-invitation">
          <Text variant="subheading" accessibilityRole="header">
            {words && !blocked
              ? setupCopy(preview?.collective ? 'businessInvite.join.title' : 'businessInvite.join.linkTitle', words)
              : setupCopy('businessInvite.join.invitation')}
          </Text>
          {shownError ? (
            <View style={[styles.notice, { backgroundColor: colors.dangerSurface }]}>
              <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
                {shownError}
              </Text>
            </View>
          ) : null}
          {!preview && !shownError ? (
            <Text variant="bodySmall" tone="muted">
              {setupCopy('businessInvite.join.loading')}
            </Text>
          ) : null}
          {preview && words ? (
            <>
              <Text variant="bodyMedium">
                {setupCopy(preview.collective ? 'businessInvite.join.body' : 'businessInvite.join.linkBody', {
                  ...words,
                  collective: collectiveInvitedTo(words.host, words.collective),
                })}
              </Text>
              {blocked ? (
                <View style={[styles.notice, { backgroundColor: colors.warningSurface }]}>
                  <Text variant="bodySmall" color={colors.warning} accessibilityRole="alert">
                    {preview.reason ?? setupCopy('join.block.unknown')}
                  </Text>
                </View>
              ) : (
                <>
                  <Text variant="bodySmall">
                    {setupCopy(preview.collective ? 'businessInvite.join.next' : 'businessInvite.join.linkNext')}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {setupCopy('businessInvite.join.once', words)}
                  </Text>
                </>
              )}
            </>
          ) : null}

          <View style={styles.actions}>
            {preview && !blocked ? (
              <>
                <Button
                  label={setupCopy('businessInvite.join.continue')}
                  fullWidth
                  loading={takeUp.isPending}
                  disabled={busy}
                  onPress={carryOn}
                />
                <Button
                  label={setupCopy('businessInvite.join.later')}
                  variant="secondary"
                  fullWidth
                  disabled={busy}
                  onPress={onDone}
                />
                <Button
                  label={setupCopy('businessInvite.join.no')}
                  variant="ghost"
                  fullWidth
                  loading={decline.isPending}
                  disabled={busy}
                  onPress={sayNo}
                />
              </>
            ) : (
              <>
                {loadError && worthAnotherTry(invitation.error) ? (
                  <Button
                    label={setupCopy('businessInvite.join.retry')}
                    fullWidth
                    loading={invitation.isFetching}
                    onPress={() => void invitation.refetch()}
                  />
                ) : null}
                <Button
                  label={setupCopy('businessInvite.join.close')}
                  variant="secondary"
                  fullWidth
                  disabled={busy}
                  onPress={onDone}
                />
                {blocked ? (
                  // Otherwise the banner would offer it for as long as it lasts.
                  <Button
                    label={setupCopy('businessInvite.join.no')}
                    variant="ghost"
                    fullWidth
                    loading={decline.isPending}
                    disabled={busy}
                    onPress={sayNo}
                  />
                ) : null}
              </>
            )}
          </View>
        </ScrollView>
      </Sheet>

      {stage.at === 'join' ? (
        <JoinCollectiveSheet
          visible={!swapping}
          collectiveId={stage.collectiveId}
          collectiveName={preview?.collective?.name ?? ''}
          venueName={preview?.venue_name ?? venueName}
          onClose={onDone}
          onOpenLinked={() => onOpenLink(null)}
        />
      ) : null}
      {stage.at === 'link' ? (
        <LinkSetupSheet
          visible={!swapping}
          prefill={prefill}
          venueName={venueName}
          venueSlug={venueSlug}
          onClose={onDone}
          onReviewRequest={onReviewRequest}
          onEditPermissions={onOpenLink}
          onSent={() => takeUp.mutate(token)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md, paddingBottom: spacing.sm },
  notice: { borderRadius: radius.md, padding: spacing.md },
  actions: { gap: spacing.sm, paddingTop: spacing.xs },
});
