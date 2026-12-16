import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import {
  BULK_SMS_QUOTE_UNAVAILABLE_LINES,
  BULK_SMS_QUOTE_UNAVAILABLE_SEND,
  bulkSmsConfirmLines,
  bulkSmsNeedsConfirm,
  bulkSmsPayLabel,
  bulkSmsTotalLine,
  type BulkSmsQuoteFigures,
} from '@/lib/communications/bulk-sms-quote-copy';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * The bulk SMS cost check (web `BulkGuestMessageModal`, 16 Dec 2026), for the app's bulk message
 * sheets: the running total under the message, and the confirmation before a send that goes past
 * the included segments. The words are the web's (`bulk-sms-quote-copy.ts`, copied).
 */
export function BulkSmsTotalLine({ quote }: { quote: BulkSmsQuoteFigures | null }) {
  const { colors } = useTheme();
  if (!quote) return null;
  const warn = bulkSmsNeedsConfirm(quote);
  return (
    <View
      testID="bulk-message-sms-total"
      accessibilityLiveRegion="polite"
      style={[
        styles.total,
        warn
          ? { borderColor: colors.warning, backgroundColor: colors.warningSurface }
          : { borderColor: colors.border, backgroundColor: colors.surface },
      ]}>
      <Text variant="caption">{bulkSmsTotalLine(quote)}</Text>
    </View>
  );
}

/** The line under the channel while SMS is chosen. */
export const BULK_SMS_CHANNEL_NOTE = 'Texts are counted against your plan’s included texts, and each one past them costs extra.';

export function BulkSmsConfirmView({
  quote,
  sending,
  onBack,
  onEmailOnly,
  onConfirm,
}: {
  /** The quote to confirm, or 'unknown' when the cost could not be checked: it asks all the same. */
  quote: BulkSmsQuoteFigures | 'unknown';
  sending: boolean;
  onBack: () => void;
  onEmailOnly: () => void;
  onConfirm: () => void;
}) {
  return (
    <View style={styles.confirm} testID="bulk-message-cost-check" accessibilityRole="alert">
      <Text variant="subheading">Check the cost before sending</Text>
      {(quote === 'unknown' ? BULK_SMS_QUOTE_UNAVAILABLE_LINES : bulkSmsConfirmLines(quote)).map((line) => (
        <Text key={line} variant="bodySmall">
          {line}
        </Text>
      ))}
      <Button
        label={sending ? 'Sending…' : quote === 'unknown' ? BULK_SMS_QUOTE_UNAVAILABLE_SEND : bulkSmsPayLabel(quote)}
        fullWidth
        loading={sending}
        disabled={sending}
        onPress={onConfirm}
        testID="bulk-message-confirm-sms"
      />
      <Button label="Send by email only" variant="secondary" fullWidth disabled={sending} onPress={onEmailOnly} testID="bulk-message-email-only" />
      <Button label="Back" variant="ghost" fullWidth disabled={sending} onPress={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  total: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm },
  confirm: { gap: spacing.md },
});
