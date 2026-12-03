import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BookingPageQrCard } from '@/components/bookingPage/BookingPageQrCard';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { hapticSuccess } from '@/lib/haptics';
import { reportActivationEvent } from '@/lib/metrics/reportActivationEvent';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { SHARE_FAILED_MESSAGE, shareBookingLink } from '@/lib/share/share-booking-link';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';

export interface ShareBookingLinkSheetProps {
  visible: boolean;
  onClose: () => void;
  /** The public booking page address. */
  url: string;
  slug: string;
  businessName: string | null | undefined;
  /** The link went out (copied or shared), so the checklist row can tick at once. */
  onShared?: () => void;
}

/**
 * "Share your booking link" from the checklist (web FR-7, the share panel): the address, Copy link,
 * Share (the phone's share sheet) and the QR code. Copying reports `booking_link_copied` and a
 * finished share `booking_link_shared` (web PL-1), which is what ticks the row on the server.
 */
export function ShareBookingLinkSheet({
  visible,
  onClose,
  url,
  slug,
  businessName,
  onShared,
}: ShareBookingLinkSheetProps) {
  const toast = useToast();
  const accessToken = useAccessToken();
  const [problem, setProblem] = useState<string | null>(null);

  const copy = async () => {
    setProblem(null);
    await Clipboard.setStringAsync(url);
    hapticSuccess();
    toast.success('Booking link copied.');
    reportActivationEvent(accessToken, 'booking_link_copied');
    onShared?.();
  };

  const share = async () => {
    setProblem(null);
    const outcome = await shareBookingLink(url, businessName);
    if (outcome === 'failed') {
      setProblem(SHARE_FAILED_MESSAGE);
      return;
    }
    if (outcome === 'shared') {
      reportActivationEvent(accessToken, 'booking_link_shared');
      onShared?.();
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.text}>
          <Text variant="title">Share your booking link</Text>
          <Text variant="bodySmall" tone="muted">
            Put it in your social media bio, on your website, or print the QR code.
          </Text>
        </View>
        <Text variant="bodySmall" tone="secondary" selectable numberOfLines={2}>
          {url.replace(/^https?:\/\//, '')}
        </Text>
        <View style={styles.actions}>
          <Button label="Copy link" size="sm" onPress={() => void copy()} />
          <Button label="Share" variant="secondary" size="sm" onPress={() => void share()} />
        </View>
        {problem ? (
          <Text variant="caption" tone="danger" accessibilityRole="alert">
            {problem}
          </Text>
        ) : null}
        <BookingPageQrCard url={url} label={businessName?.trim() || 'Book online'} slug={slug} />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.md,
  },
  text: {
    gap: spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
