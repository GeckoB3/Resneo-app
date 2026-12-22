import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { Text } from '@/components/ui/Text';
import type { SettingsCollectiveNote } from '@/lib/linked/collective-page';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** Which booking page the screen is managing. */
export type BookingPageScope = 'combined' | 'own';

/**
 * Top of the Booking page screen for a venue in a live collective (web
 * `CombinedPageScopeSwitch`, settings-booking-page-collective-scope-plan):
 * says the venue shares one booking page with the other members and switches
 * the screen between that combined page and this venue's own page. Copy is
 * the web's, verbatim.
 */
export function CombinedPageScopeSwitch({
  collective,
  scope,
  onScopeChange,
  statusLine = null,
  resting = false,
  ownPageShowing = false,
}: {
  collective: SettingsCollectiveNote;
  scope: BookingPageScope;
  onScopeChange: (scope: BookingPageScope) => void;
  /** What this venue's own page does now (web `bp.status.*`), from `own_page` on GET /api/venue/collectives. */
  statusLine?: string | null;
  /** Every booking link of the own page hands over, so the screen offers the combined page only. */
  resting?: boolean;
  /** The own page still shows (not live, paused, setting up): clients do not use the combined page yet. */
  ownPageShowing?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Card style={[styles.card, { borderColor: colors.brand }]}>
      <Text variant="overline" tone="muted">
        Collective
      </Text>
      <Text variant="subheading">{`This business is part of ${collective.name}`}</Text>
      <Text variant="bodySmall" tone="secondary">
        {`${
          collective.isHost
            ? `This business shares one booking page with the other members of ${collective.name}, and hosts it.`
            : `This business shares one booking page with the other members of ${collective.name}. ${collective.hostVenueName} hosts it.`
        }${
          // While the own page still shows, the status line below says why (web parity, review 14 Dec 2026).
          ownPageShowing ? '' : ' Clients who book with you use the shared booking page.'
        }`}
      </Text>
      {statusLine ? (
        <Text variant="bodySmall" tone="secondary" testID="own-page-status">
          {statusLine}
        </Text>
      ) : null}
      {collective.adoptedThisVenue ? (
        <Text variant="bodySmall" tone="secondary">
          The shared booking page is served at this business’s own address, so its settings are what clients
          see there.
        </Text>
      ) : null}
      {/* A resting own page shapes nothing a client can reach, so there is no own scope to open:
          what still counts of it ("Still yours to set") is edited on the combined scope (web, 14 Dec 2026). */}
      {resting ? null : (
      <View style={styles.switch}>
        <Segmented<BookingPageScope>
          options={[
            { value: 'combined', label: `Shared booking page (${collective.name})` },
            { value: 'own', label: 'This business’s own page' },
          ]}
          value={scope}
          onChange={onScopeChange}
        />
      </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  switch: {
    marginTop: spacing.xs,
  },
});
