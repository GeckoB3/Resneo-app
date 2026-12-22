import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { setupCopy } from '@/lib/linked/setup-copy';
import { useRespondLink } from '@/lib/queries/useLinkedVenues';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { InviteOnAccept, InviteOutcome } from '@/types/business-invitations';

/**
 * The invitation to your collective, on the receipt of a link you just accepted (web
 * `InviteAfterAccept`; UX audit CO-14): that it went, a retry when it did not, or an offer to send
 * it when it was not asked for. A link too narrow for a collective says so, with the way to change it.
 */
export function InviteAfterAccept({
  linkId,
  venue,
  collective,
  outcome,
  fullAccess,
  onChangeLink,
}: {
  linkId: string;
  venue: string;
  collective: InviteOnAccept;
  /** What happened to the invitation sent with the accept; null when none was. */
  outcome: InviteOutcome | null;
  fullAccess: boolean;
  onChangeLink?: (linkId: string) => void;
}) {
  const { colors } = useTheme();
  const respond = useRespondLink();
  const [sent, setSent] = useState(outcome?.invited ?? false);
  const [error, setError] = useState<string | null>(
    outcome && !outcome.invited ? (outcome.error ?? setupCopy('businessInvite.failed')) : null,
  );
  const words = { venue, collective: collective.name };

  // Sent as an accept again: on a link already accepted, that only makes sure of the invitation.
  const send = () => {
    respond.mutate(
      { linkId, action: 'accept', inviteTo: collective.id },
      {
        onSuccess: (data) => {
          if (data.invited_to?.invited) setSent(true);
          else setError(data.invited_to?.error ?? setupCopy('businessInvite.failed'));
        },
        onError: (err) => setError(err instanceof ApiError ? err.message : setupCopy('businessInvite.failed')),
      },
    );
  };

  if (sent) {
    return (
      <View style={[styles.box, { backgroundColor: colors.successSurface }]} accessibilityLiveRegion="polite">
        <Text variant="bodySmall">{setupCopy('respond.invite.sent', words)}</Text>
      </View>
    );
  }
  if (error) {
    return (
      <View style={[styles.box, { backgroundColor: colors.warningSurface }]}>
        <Text variant="bodySmall" color={colors.warning} accessibilityRole="alert">
          {setupCopy('respond.invite.failed', { ...words, error })}
        </Text>
        <Button
          label={setupCopy('respond.invite.retry')}
          variant="secondary"
          loading={respond.isPending}
          disabled={respond.isPending}
          onPress={send}
        />
      </View>
    );
  }
  if (collective.blocked) return null;
  return (
    <View style={[styles.box, { backgroundColor: colors.brandSubtle }]}>
      <Text variant="bodyMedium" accessibilityRole="header">
        {setupCopy('respond.invite.offer.heading', words)}
      </Text>
      <Text variant="bodySmall">
        {setupCopy(fullAccess ? 'respond.invite.offer.bodyFull' : 'respond.invite.offer.body', words)}
      </Text>
      {fullAccess ? (
        <Button
          label={setupCopy('respond.invite.offer.cta', words)}
          loading={respond.isPending}
          disabled={respond.isPending}
          onPress={send}
        />
      ) : onChangeLink ? (
        <Button label={setupCopy('respond.invite.offer.change')} variant="secondary" onPress={() => onChangeLink(linkId)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
});
