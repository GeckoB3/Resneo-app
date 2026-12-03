import { Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ContentColumn } from '@/components/ui/ContentColumn';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Text } from '@/components/ui/Text';
import { ApiError, apiFetch } from '@/lib/api/client';
import { takeHandoff } from '@/lib/assistant/handoff';
import { hapticSuccess } from '@/lib/haptics';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { useOpenWebDashboard } from '@/lib/web/useOpenWebDashboard';
import {
  SUPPORT_CATEGORY_OPTIONS,
  SUPPORT_URGENT_HINT,
  supportSentFrom,
  supportSentLines,
  type SupportCategory,
  type SupportSent,
} from '@/lib/support/support-copy';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';

interface SupportPayload {
  subject: string;
  message: string;
  category: SupportCategory;
  contact_email?: string;
  contact_phone?: string;
}

/**
 * Support screen — mirrors the web /dashboard/support form.
 * Posts to POST /api/venue/support. Available to all roles.
 */
export default function SupportScreen() {
  const accessToken = useAccessToken();
  const toast = useToast();
  const openWeb = useOpenWebDashboard(toast.error);

  /*
    A question that started in Ask ResNeo and did not get there arrives as a
    parked transcript ("Send this to support"), which fills the subject and the
    message so the person only has to say what they still need. Taken once, in
    the initialiser rather than an effect: reading it clears it, so a later
    visit opens blank.
  */
  const [handoff] = useState(() => takeHandoff());
  const [category, setCategory] = useState<SupportCategory>('general');
  const [subject, setSubject] = useState(handoff?.subject ?? '');
  const [message, setMessage] = useState(handoff?.message ?? '');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [sent, setSent] = useState<SupportSent | null>(null);

  const mutation = useMutation({
    mutationFn: async (payload: SupportPayload) => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>('/api/venue/support', {
        accessToken,
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (body, payload) => {
      hapticSuccess();
      setSent(supportSentFrom(body, payload.category));
    },
    onError: (error) => {
      const msg = error instanceof ApiError ? error.message : 'Failed to send message. Please try again.';
      toast.error(msg);
    },
  });

  async function handleSubmit() {
    if (!subject.trim() || !message.trim()) {
      toast.error('Please fill in a subject and message.');
      return;
    }
    await mutation.mutateAsync({
      subject: subject.trim(),
      message: message.trim(),
      category,
      ...(contactEmail.trim() ? { contact_email: contactEmail.trim() } : {}),
      ...(contactPhone.trim() ? { contact_phone: contactPhone.trim() } : {}),
    });
  }

  function handleReset() {
    setSent(null);
    setCategory('general');
    setSubject('');
    setMessage('');
    setContactEmail('');
    setContactPhone('');
  }

  const header = <Stack.Screen options={{ headerShown: true, title: 'Support' }} />;

  if (sent) {
    const lines = supportSentLines(sent);
    return (
      <Screen padded>
        {header}
        <View style={styles.successContainer}>
          <ContentColumn>
            <Card>
              <View style={styles.successContent}>
                <Text variant="heading" style={styles.successTitle}>
                  Message sent
                </Text>
                {lines.reference ? (
                  <Text variant="bodyMedium" style={styles.successBody} selectable testID="support-sent-reference">
                    {lines.reference}
                  </Text>
                ) : null}
                <Text variant="bodySmall" tone="secondary" style={styles.successBody}>
                  {lines.body}
                </Text>
                {lines.urgent ? (
                  <Text variant="bodySmall" tone="danger" style={styles.successBody}>
                    {lines.urgent}
                  </Text>
                ) : null}
                <Button label="Send another message" variant="secondary" onPress={handleReset} />
              </View>
            </Card>
          </ContentColumn>
        </View>
      </Screen>
    );
  }

  return (
    // Scrolls with the keyboard (AP-9): the message field sits low on a phone, and a plain
    // ScrollView left it under the keyboard on Android, where the window no longer resizes.
    <Screen scroll keyboardAvoiding>
      {header}
      {/* One column of fields, capped and centred on a tablet — a label at the
          far left of a 1000dp row is nowhere near the input it names. */}
      <ContentColumn style={styles.column}>
        <Text variant="bodySmall" tone="secondary">
          Need help? Send us a message and we&apos;ll get back to you as soon as we can.
        </Text>

        {/* Help centre link */}
        {/* HF-19: in the in-app browser, as every other web page the app opens, not out of the app. */}
        <Card onPress={() => openWeb('/help')}>
          <View style={styles.helpRow}>
            <View style={styles.helpText}>
              <Text variant="label">Browse the help centre</Text>
              <Text variant="caption" tone="muted">
                Find guides and answers before contacting support.
              </Text>
            </View>
          </View>
        </Card>

        {/* Form */}
        <Card>
          <View style={styles.form}>
            <View>
              <Text variant="label" tone="secondary" style={styles.fieldLabel}>
                Category
              </Text>
              <Segmented options={SUPPORT_CATEGORY_OPTIONS} value={category} onChange={setCategory} />
              {category === 'urgent' ? (
                <Text variant="caption" tone="secondary" style={styles.fieldHint}>
                  {SUPPORT_URGENT_HINT}
                </Text>
              ) : null}
            </View>

            <Input
              label="Subject"
              value={subject}
              onChangeText={setSubject}
              placeholder="Brief summary of your question"
              maxLength={200}
              returnKeyType="next"
            />

            <Input
              label="Message"
              value={message}
              onChangeText={setMessage}
              placeholder="Describe your issue or question in detail…"
              multiline
              style={styles.messageInput}
              maxLength={5000}
            />
            <Text variant="caption" tone="muted" style={styles.charCount}>
              {message.length}/5000
            </Text>

            <Input
              label="Your email (optional)"
              value={contactEmail}
              onChangeText={setContactEmail}
              placeholder="Best address to reach you"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              helper="Helps us reply directly if it differs from your login email."
              maxLength={255}
            />

            <Input
              label="Phone number (optional)"
              value={contactPhone}
              onChangeText={setContactPhone}
              placeholder="Best number to call you on"
              keyboardType="phone-pad"
              maxLength={40}
            />

            <Button
              label="Send message"
              fullWidth
              loading={mutation.isPending}
              disabled={!subject.trim() || !message.trim()}
              onPress={() => void handleSubmit()}
            />
          </View>
        </Card>

        {/* Other contact methods */}
        <Card>
          <Text variant="label" style={styles.otherContactTitle}>
            Other ways to reach us
          </Text>
          <Text
            variant="bodySmall"
            tone="secondary"
            style={styles.emailLink}
            onPress={() => void Linking.openURL('mailto:support@resneo.com').catch(() => undefined)}>
            support@resneo.com
          </Text>
        </Card>

        <View style={styles.spacer} />
      </ContentColumn>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: {
    gap: spacing.md,
  },
  fieldHint: {
    marginTop: spacing.xs,
  },
  fieldLabel: {
    marginBottom: spacing.sm,
  },
  form: {
    gap: spacing.md,
  },
  messageInput: {
    minHeight: 120,
    textAlignVertical: 'top',
  },
  charCount: {
    textAlign: 'right',
    marginTop: -spacing.xs,
  },
  helpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  helpText: {
    flex: 1,
    gap: 2,
  },
  otherContactTitle: {
    marginBottom: spacing.sm,
  },
  emailLink: {
    textDecorationLine: 'underline',
  },
  successContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  successContent: {
    gap: spacing.md,
    alignItems: 'center',
  },
  successTitle: {
    textAlign: 'center',
  },
  successBody: {
    textAlign: 'center',
  },
  spacer: {
    height: spacing.xl,
  },
});
