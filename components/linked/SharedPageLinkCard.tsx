import { useRouter, type Href } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { areaCopy } from '@/lib/collective-area/copy';
import { spacing } from '@/theme/index';

/**
 * Where the shared booking page is run (UX audit CO-15): Manage Collective is its one home, and the
 * places it used to be edited say so and go there.
 */
export function SharedPageLinkCard({ collective }: { collective: { name: string; isHost: boolean } }) {
  const router = useRouter();
  return (
    <Card style={styles.card} testID="shared-page-link">
      <Text variant="bodyMedium" accessibilityRole="header">
        {areaCopy('page.link.title')}
      </Text>
      <Text variant="bodySmall" tone="secondary">
        {areaCopy(collective.isHost ? 'page.link.hostBody' : 'page.link.memberBody', { collective: collective.name })}
      </Text>
      <Button
        label={areaCopy('page.link.open')}
        fullWidth
        onPress={() => router.push('/collective-area?tab=page' as Href)}
      />
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: spacing.md } });
