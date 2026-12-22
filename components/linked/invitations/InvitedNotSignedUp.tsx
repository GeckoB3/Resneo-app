import { format, parseISO } from 'date-fns';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ShareInvitation } from '@/components/linked/invitations/ShareInvitation';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { setupCopy } from '@/lib/linked/setup-copy';
import {
  useBusinessInvitations,
  useCancelBusinessInvitation,
  useResendBusinessInvitation,
} from '@/lib/queries/useBusinessInvitations';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { BusinessInvitation, SendableInvitation } from '@/types/business-invitations';

const day = (iso: string) => format(parseISO(iso), 'd MMMM');

/**
 * "Invited, not signed up yet" (web `InvitedNotSignedUp`; UX audit CO-3): the invitations this
 * business has out, with Resend and Cancel invitation. Nothing is shown when there are none, or on a
 * server without them.
 */
export function InvitedNotSignedUp({
  show,
}: {
  /** Every invitation, or only the ones to join the collective. */
  show: 'all' | 'collective';
}) {
  const { colors } = useTheme();
  const toast = useToast();
  const invitations = useBusinessInvitations();
  const resend = useResendBusinessInvitation();
  const cancel = useCancelBusinessInvitation();
  const [sharing, setSharing] = useState<SendableInvitation | null>(null);
  const [cancelling, setCancelling] = useState<BusinessInvitation | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (invitations.isError && !invitations.data) {
    return (
      <Card style={styles.card}>
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
          {setupCopy('businessInvite.list.failed')}
        </Text>
        <Button
          label={setupCopy('businessInvite.list.retry')}
          variant="secondary"
          size="sm"
          style={styles.start}
          loading={invitations.isFetching}
          onPress={() => void invitations.refetch()}
        />
      </Card>
    );
  }
  const rows = (invitations.data?.invitations ?? []).filter((i) => show === 'all' || i.collective !== null);
  // The sheet stays up after its row has gone, so somebody part way through sending is not cut off.
  if (!sharing && (!invitations.data?.available || rows.length === 0)) return null;

  const busy = resend.isPending || cancel.isPending;

  const sendAgain = (invitation: BusinessInvitation) => {
    setError(null);
    resend.mutate(invitation.id, {
      onSuccess: setSharing,
      onError: (err) => setError(err instanceof ApiError ? err.message : setupCopy('businessInvite.list.resendFailed')),
    });
  };
  const cancelNow = () => {
    const target = cancelling;
    if (!target) return;
    setError(null);
    cancel.mutate(target.id, {
      onSuccess: () => toast.success(setupCopy('businessInvite.list.cancelled', { name: target.name })),
      onError: (err) => setError(err instanceof ApiError ? err.message : setupCopy('businessInvite.list.cancelFailed')),
      onSettled: () => setCancelling(null),
    });
  };

  return (
    <View style={styles.section} testID="invited-not-signed-up">
      <Text variant="subheading" accessibilityRole="header">
        {setupCopy('businessInvite.list.heading')}
      </Text>
      {error ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Card padded={false}>
        {rows.map((invitation, index) => (
          <View
            key={invitation.id}
            style={[styles.row, index > 0 ? [styles.divider, { borderTopColor: colors.border }] : null]}
          >
            <Text variant="bodyMedium">{invitation.name}</Text>
            <Text variant="caption" {...(invitation.expired ? { color: colors.warning } : { tone: 'secondary' as const })}>
              {invitation.expired
                ? setupCopy('businessInvite.list.expired', { expires: day(invitation.expires_at) })
                : setupCopy('businessInvite.list.sent', {
                    date: day(invitation.last_sent_at),
                    expires: day(invitation.expires_at),
                  })}
            </Text>
            <View style={styles.actions}>
              <Button
                label={setupCopy('businessInvite.list.resend')}
                accessibilityLabel={setupCopy('businessInvite.list.resendAria', { name: invitation.name })}
                variant="secondary"
                size="sm"
                disabled={busy}
                loading={resend.isPending && resend.variables === invitation.id}
                onPress={() => sendAgain(invitation)}
              />
              <Button
                label={setupCopy('businessInvite.list.cancel')}
                accessibilityLabel={setupCopy('businessInvite.list.cancelAria', { name: invitation.name })}
                variant="ghost"
                size="sm"
                disabled={busy}
                onPress={() => setCancelling(invitation)}
              />
            </View>
          </View>
        ))}
      </Card>

      <Sheet visible={sharing !== null} onClose={() => setSharing(null)} maxHeight="92%">
        {sharing ? (
          <ScrollView contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled">
            <Text variant="subheading" accessibilityRole="header">
              {setupCopy('businessInvite.share.title', { name: sharing.name })}
            </Text>
            <ShareInvitation invitation={sharing} />
            <Button label={setupCopy('businessInvite.share.done')} variant="ghost" fullWidth onPress={() => setSharing(null)} />
          </ScrollView>
        ) : null}
      </Sheet>
      <ConfirmSheet
        visible={cancelling !== null}
        title={setupCopy('businessInvite.list.cancelTitle', { name: cancelling?.name ?? '' })}
        message={setupCopy('businessInvite.list.cancelBody')}
        confirmLabel={setupCopy('businessInvite.list.cancel')}
        cancelLabel={setupCopy('businessInvite.list.keep')}
        loading={cancel.isPending}
        onConfirm={cancelNow}
        onClose={() => setCancelling(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  card: { gap: spacing.sm },
  start: { alignSelf: 'flex-start' },
  row: { paddingHorizontal: spacing.base, paddingVertical: spacing.md, gap: spacing.xs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.xs },
  sheet: { gap: spacing.md, paddingBottom: spacing.sm },
});
