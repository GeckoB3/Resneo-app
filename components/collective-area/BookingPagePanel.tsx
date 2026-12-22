import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EmbedAndQrSection } from '@/components/bookingPage/EmbedAndQrSection';
import { TeamProfilesSheet } from '@/components/bookingPage/TeamProfilesSheet';
import { CombinedPageScopeContent } from '@/components/linked/CombinedPageScopeContent';
import { Text } from '@/components/ui/Text';
import { areaCopy } from '@/lib/collective-area/copy';
import { useEmbedAccent } from '@/lib/embed/useEmbedAccent';
import { combinedScopeEmbedTarget } from '@/lib/linked/collective-page';
import { collectiveSettingsCopy } from '@/lib/linked/collective-settings-copy';
import { useCollectives } from '@/lib/queries/useCollectives';
import { webOrigin } from '@/lib/web/web-origin';
import { useVenueContext } from '@/providers/VenueProvider';
import { spacing } from '@/theme/index';

/**
 * Manage Collective, Booking page (web `?tab=page`; UX audit CO-15): everything about the shared
 * booking page in one place. The host changes its look, names and address; a member reads how it
 * appears and changes its own people and contact details; both get the website code and QR code
 * once clients can use the page.
 */
export function BookingPagePanel({
  collectiveId,
  isHost,
  hostName,
  onOpenServices,
  onEnded,
}: {
  collectiveId: string;
  isHost: boolean;
  hostName: string;
  /** Back to the Services section, which also holds a member's Leave. */
  onOpenServices: () => void;
  onEnded: () => void;
}) {
  const router = useRouter();
  const { venue, isLoading } = useVenueContext();
  const accent = useEmbedAccent(venue, { canSave: !isLoading });
  const query = useCollectives();
  const [teamOpen, setTeamOpen] = useState(false);
  const embed = useMemo(
    () => combinedScopeEmbedTarget((query.data?.collectives ?? []).find((c) => c.id === collectiveId) ?? null),
    [query.data?.collectives, collectiveId],
  );

  return (
    <View style={styles.root} testID="collective-booking-page">
      <View style={styles.intro}>
        <Text variant="subheading" accessibilityRole="header">
          {areaCopy('page.tab.title')}
        </Text>
        <Text variant="bodySmall" tone="secondary">
          {isHost ? areaCopy('page.tab.hostBody') : areaCopy('page.tab.memberBody', { host: hostName })}
        </Text>
      </View>
      <CombinedPageScopeContent
        collectiveId={collectiveId}
        inManageCollective
        onOpenManageCollective={onOpenServices}
        onOpenLinkedVenues={() => router.push('/linked-venues' as Href)}
        onDissolved={onEnded}
        onEditPeople={() => setTeamOpen(true)}
      />
      {embed ? (
        <EmbedAndQrSection
          webBase={webOrigin()}
          venueSlug={venue?.slug ?? null}
          venueName={venue?.name ?? 'Your business'}
          accent={accent}
          lockedCollective={embed}
        />
      ) : null}
      <TeamProfilesSheet
        visible={teamOpen}
        onClose={() => setTeamOpen(false)}
        title={collectiveSettingsCopy.yourPeopleTitle}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  intro: { gap: spacing.xxs },
});
