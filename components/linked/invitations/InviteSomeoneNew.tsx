import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ShareInvitation } from '@/components/linked/invitations/ShareInvitation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { setupCopy } from '@/lib/linked/setup-copy';
import { useBusinessInvitations, useCreateBusinessInvitation } from '@/lib/queries/useBusinessInvitations';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { SendableInvitation } from '@/types/business-invitations';

/**
 * "Not on ResNeo yet? Send them an invitation" (web `InviteSomeoneNew`; UX audit CO-3), always there
 * under a search for a business: in Manage Collective's Invite and in Link with a business. It asks
 * for a name, makes the invitation, and shows the ways to send it.
 *
 * Shows nothing on a server that does not have invitations yet. A block, never a sheet of its own:
 * it sits inside sheets, and a second one over them would not open on iOS.
 */
export function InviteSomeoneNew() {
  const { colors } = useTheme();
  const invitations = useBusinessInvitations();
  const create = useCreateBusinessInvitation();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<SendableInvitation | null>(null);

  if (!invitations.data?.available) return null;
  // To join the collective this business hosts, or, when it hosts none, to link with it.
  const collective = invitations.data.collective;

  const submit = () => {
    if (create.isPending) return;
    if (!name.trim()) {
      setError(setupCopy('businessInvite.name.missing'));
      return;
    }
    setError(null);
    create.mutate(
      { name: name.trim(), collectiveId: collective?.id ?? null },
      {
        onSuccess: (invitation) => {
          setMade(invitation);
          setName('');
        },
        onError: (err) => setError(err instanceof ApiError ? err.message : setupCopy('businessInvite.failed')),
      },
    );
  };

  return (
    <View
      style={[styles.root, { borderColor: colors.border, backgroundColor: colors.surface }]}
      testID="invite-someone-new"
    >
      {made ? (
        <>
          <Text variant="bodyMedium" accessibilityRole="header">
            {setupCopy('businessInvite.share.title', { name: made.name })}
          </Text>
          <ShareInvitation invitation={made} />
          <Button label={setupCopy('businessInvite.share.done')} variant="ghost" fullWidth onPress={() => setMade(null)} />
        </>
      ) : (
        <>
          <Text variant="bodyMedium" accessibilityRole="header">
            {setupCopy('businessInvite.heading')}
          </Text>
          <Text variant="bodySmall" tone="secondary">
            {collective
              ? setupCopy('businessInvite.body.collective', { collective: collective.name })
              : setupCopy('businessInvite.body.link')}
          </Text>
          <Input
            label={setupCopy('businessInvite.name.label')}
            helper={setupCopy('businessInvite.name.help')}
            error={error ?? undefined}
            value={name}
            onChangeText={(v) => {
              setName(v);
              setError(null);
            }}
            maxLength={80}
            autoCapitalize="words"
            autoComplete="off"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          <Button
            label={setupCopy('businessInvite.create')}
            variant="secondary"
            fullWidth
            loading={create.isPending}
            disabled={create.isPending}
            onPress={submit}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: radius.card, padding: spacing.md, gap: spacing.sm },
});
