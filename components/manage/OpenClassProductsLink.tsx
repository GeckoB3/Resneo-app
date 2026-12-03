import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@/components/ui/Text';
import { minTouchTarget, spacing } from '@/theme/index';

/** The app's class packs, courses and memberships screen. */
export const CLASS_PRODUCTS_ROUTE = '/manage/class-products' as Href;

/**
 * Booking settings, "Class packs, courses & memberships" (AP-2, review 2 Dec 2026): this was text
 * styled like a link, "Manage from web dashboard", that could not be tapped, though the app has its
 * own Class products screen. Now it opens it.
 */
export function OpenClassProductsLink() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(CLASS_PRODUCTS_ROUTE)}
      hitSlop={8}
      style={styles.link}
      testID="open-class-products">
      <Text variant="caption" tone="brand" style={styles.text}>
        Open Class products
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: {
    alignSelf: 'flex-start',
    minHeight: minTouchTarget - 16,
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  text: {
    textDecorationLine: 'underline',
  },
});
