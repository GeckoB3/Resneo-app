import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform, StyleSheet } from 'react-native';

import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/index';

/** Where a new business starts its free trial (the web's plan chooser). */
export const NEW_BUSINESS_SIGNUP_URL = 'https://www.resneo.com/signup/choose-plan';

/**
 * The line for a business that has no account yet (AP-5, owner decision 2, 2 Dec 2026). The app
 * stays sign-in only: it never sells a plan, it only says where to start.
 *
 * On iPhone "resneo.com" is plain text with no link. App Store rule 3.1.1 does not let an app
 * send people to buy outside it, and a free trial that asks for a card counts. On Android the
 * address opens the plan chooser in the in-app browser.
 */
export function NewBusinessLine({ platform = Platform.OS }: { platform?: string }) {
  if (platform !== 'android') {
    return (
      <Text variant="bodySmall" tone="secondary" style={styles.line}>
        New to ResNeo? Start your free trial at resneo.com.
      </Text>
    );
  }
  return (
    <Text variant="bodySmall" tone="secondary" style={styles.line}>
      New to ResNeo? Start your free trial at{' '}
      <Text
        variant="bodySmall"
        tone="brand"
        accessibilityRole="link"
        accessibilityHint="Opens the ResNeo website"
        onPress={() => {
          void WebBrowser.openBrowserAsync(NEW_BUSINESS_SIGNUP_URL).catch(() =>
            Linking.openURL(NEW_BUSINESS_SIGNUP_URL).catch(() => undefined),
          );
        }}
        style={styles.link}>
        resneo.com
      </Text>
      .
    </Text>
  );
}

const styles = StyleSheet.create({
  line: {
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  link: {
    textDecorationLine: 'underline',
  },
});
