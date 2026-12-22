import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { useUpdateGuest } from '@/lib/queries/useGuestMutations';
import { spacing } from '@/theme/index';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type PaymentReceiptNoteProps = {
  guestName: string;
  /** Null: none on file. Undefined: this person may not see it, or it was not sent to the app. */
  guestEmail?: string | null;
  /** The client's record, when this person may add an email to it. */
  guestId?: string | null;
};

/**
 * What happens about a receipt after a card payment (UX audit MO-5). The server emails one only to a
 * client with an email address, and the sheet used to say it had been sent whatever they had. With
 * none on file it says so, and offers a box to add one, so the next receipt goes out by itself.
 */
export function PaymentReceiptNote({ guestName, guestEmail, guestId = null }: PaymentReceiptNoteProps) {
  if (guestEmail === undefined) {
    return (
      <Text variant="bodySmall" tone="muted">
        {`If ${guestName} has an email on file, we're emailing them a receipt.`}
      </Text>
    );
  }
  if (guestEmail) {
    return (
      <Text variant="bodySmall" tone="muted">
        {`We're emailing a receipt to ${guestName}.`}
      </Text>
    );
  }
  return (
    <View style={styles.none}>
      <Text variant="bodyMedium">No email on file, so no receipt was sent.</Text>
      {guestId ? <AddEmail guestId={guestId} guestName={guestName} /> : null}
    </View>
  );
}

function AddEmail({ guestId, guestName }: { guestId: string; guestName: string }) {
  const update = useUpdateGuest(guestId);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  if (saved) {
    return (
      <Text variant="bodySmall" tone="success" accessibilityRole="alert">
        {`Saved. Receipts will go to ${saved} from the next payment. Share this one below.`}
      </Text>
    );
  }

  async function save() {
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address)) {
      hapticWarning();
      setError('Check the email address.');
      return;
    }
    setError(null);
    try {
      await update.mutateAsync({ email: address });
      hapticSuccess();
      setSaved(address);
    } catch (e) {
      hapticWarning();
      setError(e instanceof ApiError ? e.message : 'Could not save the email. Please try again.');
    }
  }

  return (
    <View style={styles.add}>
      <Input
        label={`Add an email for ${guestName}`}
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          setError(null);
        }}
        error={error ?? undefined}
        helper="They'll get their receipts by email from the next payment."
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        editable={!update.isPending}
      />
      <Button
        label="Save email"
        variant="secondary"
        size="sm"
        onPress={() => void save()}
        loading={update.isPending}
        disabled={!email.trim()}
        style={styles.save}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  none: { gap: spacing.md },
  add: { gap: spacing.sm },
  save: { alignSelf: 'flex-start' },
});
