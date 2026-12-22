import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { CollectiveSetupSheet } from '@/components/linked/setup/CollectiveSetupSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { setupCopy } from '@/lib/linked/setup-copy';
import { useIncomingLinks } from '@/lib/queries/useLinkedVenues';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * For a host whose shared booking page has two businesses and nothing on it yet: what is missing,
 * and Continue setup, here in Manage Collective. It was only on the list of collectives, which the
 * More tab no longer names (UX audit CO-15).
 */
export function FinishSetupCard({
  collectiveId,
  venueName,
  onChanged,
}: {
  collectiveId: string;
  venueName: string;
  onChanged: () => void;
}) {
  const { colors } = useTheme();
  const feed = useIncomingLinks();
  const [open, setOpen] = useState(false);
  const needed = (feed.data?.collectiveSetup ?? []).some((c) => c.collectiveId === collectiveId);
  // The sheet stays up after the page goes live, so its last step is not taken away.
  if (!needed && !open) return null;
  return (
    <>
      {needed ? (
        <Card style={[styles.card, { borderColor: colors.warning, borderWidth: 1 }]} testID="finish-collective-setup">
          <Text variant="bodySmall">{setupCopy('finish.row.notLive')}</Text>
          <Button label={setupCopy('finish.row.cta')} fullWidth onPress={() => setOpen(true)} />
        </Card>
      ) : null}
      <CollectiveSetupSheet
        visible={open}
        collectiveId={collectiveId}
        venueName={venueName}
        onClose={() => setOpen(false)}
        onChanged={() => {
          onChanged();
          void feed.refetch();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: spacing.md } });
