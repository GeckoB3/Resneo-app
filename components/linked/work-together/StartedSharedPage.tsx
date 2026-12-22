import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ShareInvitation } from '@/components/linked/invitations/ShareInvitation';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { formatVenueList, setupCopy } from '@/lib/linked/setup-copy';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { StartedCollective } from '@/types/business-invitations';

/** After "Create and invite" (web `StartedSharedPage`; CO-6): who was asked, and the invitations left to send. */
export function StartedSharedPage({ started }: { started: StartedCollective }) {
  const router = useRouter();
  const { colors } = useTheme();
  const [open, setOpen] = useState<string | null>(started.to_send.length === 1 ? started.to_send[0]!.id : null);
  return (
    <View style={styles.root} testID="started-shared-page">
      <Text variant="heading" accessibilityRole="header" accessibilityLiveRegion="polite">
        {setupCopy('together.done.title', { collective: started.collective.name })}
      </Text>
      {started.invited.length > 0 ? (
        <Text variant="body">
          {setupCopy('together.done.sent', { venueList: formatVenueList(started.invited.map((v) => v.name)) })}
        </Text>
      ) : null}
      {started.not_invited.map((one) => (
        <View key={one.name} style={[styles.notice, { backgroundColor: colors.warningSurface }]}>
          <Text variant="bodySmall">{setupCopy('together.done.notInvited', { name: one.name, reason: one.reason })}</Text>
        </View>
      ))}
      {started.to_send.length > 0 ? (
        <>
          <Text variant="bodyMedium">{setupCopy('together.done.toSend')}</Text>
          {started.to_send.map((invitation) => {
            const showing = open === invitation.id;
            return (
              <Card key={invitation.id} style={styles.card}>
                <Button
                  label={setupCopy('together.done.send', { name: invitation.name })}
                  variant="secondary"
                  fullWidth
                  accessibilityState={{ expanded: showing }}
                  onPress={() => setOpen(showing ? null : invitation.id)}
                />
                {showing ? <ShareInvitation invitation={invitation} /> : null}
              </Card>
            );
          })}
        </>
      ) : null}
      <Text variant="bodySmall" tone="secondary">
        {setupCopy('together.done.next')}
      </Text>
      <Button
        label={setupCopy('together.done.manage')}
        fullWidth
        onPress={() => router.replace('/collective-area' as Href)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  card: { gap: spacing.md },
  notice: { borderRadius: radius.md, padding: spacing.md },
});
