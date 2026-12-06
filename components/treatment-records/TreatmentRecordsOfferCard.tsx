import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TreatmentRecordsSwitchOnSheet } from '@/components/treatment-records/TreatmentRecordsSwitchCard';
import { Button } from '@/components/ui/Button';
import { CollapsibleCard } from '@/components/ui/CollapsibleCard';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { postDismissPrompt } from '@/lib/pos/switches/api';
import { TR_COPY } from '@/lib/treatment-records/copy';
import { useVenueContext } from '@/providers/VenueProvider';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { spacing } from '@/theme/index';

/**
 * Treatment records while the feature is switched off (web plan Appendix G), on a booking and on a
 * client, where the records would be, so nobody has to hunt through settings for them:
 *   - an admin gets "Switch on treatment records", which opens the same sheet as Booking settings,
 *     with the same tick (nothing changes until they switch on);
 *   - a team member with a calendar is told to ask an admin.
 * "Don't show this again" hides it for this person on every device (`treatment_records_offer`).
 * The server decides who sees it (`venue.treatment_records_offer`); Front desk never does.
 */
export function TreatmentRecordsOfferCard({ offer }: { offer: 'switch_on' | 'ask_admin' }) {
  const accessToken = useAccessToken();
  const { refetch } = useVenueContext();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [hiding, setHiding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (hidden) return null;

  async function hide() {
    if (!accessToken) return;
    setHiding(true);
    setError(null);
    try {
      await postDismissPrompt(accessToken, 'treatment_records_offer');
      setHidden(true);
      refetch();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not hide this. Please try again.');
    } finally {
      setHiding(false);
    }
  }

  return (
    <CollapsibleCard title={TR_COPY.sectionTitle} summary={TR_COPY.offerHint}>
      <View style={styles.body}>
        <Text variant="bodySmall">{TR_COPY.offerIntro}</Text>
        <Text variant="bodySmall" tone="secondary">
          {offer === 'switch_on' ? TR_COPY.offerAdmin : TR_COPY.offerStaff}
        </Text>
        {error ? (
          <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {offer === 'switch_on' ? <Button label={TR_COPY.offerSwitchOn} size="sm" onPress={() => setSheetOpen(true)} /> : null}
        <Button label={TR_COPY.offerHide} variant="ghost" size="sm" loading={hiding} onPress={() => void hide()} />
      </View>
      {offer === 'switch_on' ? (
        <TreatmentRecordsSwitchOnSheet
          visible={sheetOpen}
          onClose={() => setSheetOpen(false)}
          onSwitchedOn={() => {
            setSheetOpen(false);
            // The venue is read again: the switch and this person's access then show the records.
            refetch();
          }}
        />
      ) : null}
    </CollapsibleCard>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.sm,
  },
});
