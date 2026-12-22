import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { hapticSuccess } from '@/lib/haptics';
import { setupCopy } from '@/lib/linked/setup-copy';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { SendableInvitation } from '@/types/business-invitations';

/**
 * The ways to send an invitation somebody just made (web `ShareInvitation`; UX audit CO-3): the
 * phone's own share sheet with the words already written, the link to copy, and a picture to scan
 * for somebody standing beside you. ResNeo sends nothing itself.
 */
export function ShareInvitation({ invitation }: { invitation: SendableInvitation }) {
  const { colors } = useTheme();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const send = async () => {
    setError(null);
    try {
      // The words carry the address, so it is not passed again as a `url` (iOS would send it twice).
      await Share.share(
        { message: invitation.message, title: invitation.subject },
        { subject: invitation.subject, dialogTitle: setupCopy('businessInvite.share.title', { name: invitation.name }) },
      );
    } catch {
      setError(setupCopy('app.invite.share.failed'));
    }
  };

  const copy = async () => {
    setError(null);
    try {
      await Clipboard.setStringAsync(invitation.url);
      hapticSuccess();
      setCopied(true);
    } catch {
      setError(setupCopy('app.invite.share.copyFailed'));
    }
  };

  return (
    <View style={styles.root} testID="share-invitation">
      <Text variant="bodySmall" tone="secondary">
        {setupCopy('app.invite.share.body')}
      </Text>
      <Button label={setupCopy('app.invite.share.send')} fullWidth onPress={() => void send()} />

      {invitation.qr_data_url ? (
        <View style={styles.qrBlock}>
          <Image
            source={{ uri: invitation.qr_data_url }}
            style={[styles.qr, { borderColor: colors.border }]}
            contentFit="contain"
            accessibilityLabel={setupCopy('businessInvite.share.qrAlt', { name: invitation.name })}
          />
          <Text variant="caption" tone="secondary" style={styles.centred}>
            {setupCopy('businessInvite.share.qr')}
          </Text>
        </View>
      ) : null}

      <View style={[styles.address, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text variant="caption" tone="muted">
          {setupCopy('businessInvite.share.address')}
        </Text>
        <Text variant="bodySmall" selectable numberOfLines={2}>
          {invitation.url}
        </Text>
      </View>
      <View accessibilityLiveRegion="polite">
        <Button
          label={setupCopy(copied ? 'businessInvite.share.copied' : 'businessInvite.share.copy')}
          variant="secondary"
          fullWidth
          onPress={() => void copy()}
        />
      </View>
      {error ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Text variant="caption" tone="muted">
        {setupCopy('businessInvite.share.once')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  qrBlock: { alignItems: 'center', gap: spacing.sm },
  centred: { textAlign: 'center' },
  // A QR code is read dark on light, in either theme.
  qr: { width: 200, height: 200, borderRadius: radius.card, borderWidth: 1, backgroundColor: '#FFFFFF' },
  address: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    gap: spacing.xxs,
  },
});
