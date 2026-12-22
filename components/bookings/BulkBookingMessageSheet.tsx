import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { GuestMessageChannelPicker } from '@/components/messaging/GuestMessageChannelPicker';
import { GuestMessageComposerHint } from '@/components/messaging/GuestMessageComposerHint';
import { BULK_SMS_CHANNEL_NOTE, BulkSmsConfirmView, BulkSmsTotalLine } from '@/components/messaging/BulkSmsCost';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useDiscardGuard } from '@/components/ui/DiscardGuard';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { apiFetch } from '@/lib/api/client';
import { bulkSmsNeedsConfirm, type BulkSmsQuoteFigures } from '@/lib/communications/bulk-sms-quote-copy';
import type { GuestMessageChannel } from '@/lib/communications/guest-message-channel';
import { fetchBulkSmsQuote, QUOTE_ROUTE_MISSING, useBulkSmsQuote } from '@/lib/queries/useBulkSmsQuote';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';
import type { BookingListRow } from '@/types/booking-list';

/**
 * Message the clients of the ticked bookings: one message per booking (web `BulkGuestMessageModal`
 * on the bookings list). Email only to begin with; with SMS chosen, the running total of texts and
 * segments, and before a send past the plan's included segments, the cost and a question first,
 * with "Send by email only" as the way out (web, 16 Dec 2026). Moved out of the Bookings tab.
 */
export function BulkBookingMessageSheet({ bookings, onClose }: { bookings: BookingListRow[]; onClose: () => void }) {
  const toast = useToast();
  const [message, setMessage] = useState('');
  const [channel, setChannel] = useState<GuestMessageChannel>('email');
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState<BulkSmsQuoteFigures | 'unknown' | null>(null);
  const target = { booking_ids: bookings.map((b) => b.id) };
  const { quote, accessToken } = useBulkSmsQuote(target, message, channel);

  const { sheetProps, requestClose } = useDiscardGuard({
    dirty: message.trim() !== '',
    onClose,
    busy: sending,
    title: 'Discard this message?',
    message: 'It has not been sent.',
    discardLabel: 'Discard message',
  });

  async function send(sendChannel: GuestMessageChannel) {
    const text = message.trim();
    if (!text || !accessToken) return;
    setSending(true);
    let failed = 0;
    for (const booking of bookings) {
      try {
        await apiFetch(`/api/venue/bookings/${booking.id}/message`, {
          accessToken,
          method: 'POST',
          body: JSON.stringify({ message: text, channel: sendChannel }),
        });
      } catch {
        failed += 1;
      }
    }
    setSending(false);
    const total = bookings.length;
    if (failed > 0) {
      toast.error(`${total - failed} sent, ${failed} failed.`);
    } else {
      toast.success(`Message sent to ${total} client${total === 1 ? '' : 's'}.`);
    }
    onClose();
  }

  /** With SMS chosen, the cost of exactly this text first; past the included segments, ask. */
  async function handleSend() {
    const text = message.trim();
    if (!text || sending || checking) return;
    if (channel !== 'email') {
      setChecking(true);
      const fresh = await fetchBulkSmsQuote(accessToken, target, text, channel);
      setChecking(false);
      if (fresh === null) {
        setConfirming('unknown');
        return;
      }
      if (fresh !== QUOTE_ROUTE_MISSING && bulkSmsNeedsConfirm(fresh)) {
        setConfirming(fresh);
        return;
      }
    }
    await send(channel);
  }

  return (
    <Sheet visible={bookings.length > 0} {...sheetProps}>
      {confirming ? (
        <BulkSmsConfirmView
          quote={confirming}
          sending={sending}
          onBack={() => setConfirming(null)}
          onEmailOnly={() => void send('email')}
          onConfirm={() => void send(channel)}
        />
      ) : (
        <View style={styles.body}>
          <Text variant="subheading">
            Message {bookings.length} client{bookings.length === 1 ? '' : 's'}
          </Text>
          <GuestMessageChannelPicker label="Channel" value={channel} onChange={setChannel} disabled={sending} />
          {channel !== 'email' ? (
            <Text variant="caption" tone="muted">
              {BULK_SMS_CHANNEL_NOTE}
            </Text>
          ) : null}
          <Input
            testID="bulk-booking-msg-body"
            label="Message"
            placeholder="Type your message…"
            value={message}
            onChangeText={setMessage}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
          />
          <GuestMessageComposerHint message={message} channel={channel} segments={quote?.segments_each} />
          <BulkSmsTotalLine quote={quote} />
          <Button
            label={sending ? 'Sending…' : checking ? 'Checking…' : 'Send message'}
            variant="primary"
            fullWidth
            loading={sending || checking}
            disabled={!message.trim() || sending || checking}
            onPress={() => void handleSend()}
          />
          <Button label="Cancel" variant="ghost" fullWidth onPress={requestClose} />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
});
