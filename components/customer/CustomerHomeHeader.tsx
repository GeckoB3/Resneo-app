import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useAppMode } from '@/lib/mode/useAppMode';
import { useCustomerProfile } from '@/lib/queries/useCustomerProfile';
import type { CustomerHome } from '@/lib/queries/useCustomerHome';
import { spacing } from '@/theme/index';
import { Button } from '@/components/ui/Button';

type Props = { home: CustomerHome };

/**
 * The hub's greeting, and the way back to the venue app for anyone who has one.
 *
 * The switcher lives here rather than in a tab bar or a settings screen because
 * a dual-role person needs it on arrival: they have just been routed somewhere
 * by a preference, and if the preference was wrong the fix should be the first
 * thing they can reach, not something to go hunting for.
 */
export function CustomerHomeHeader({ home }: Props) {
  const router = useRouter();
  const { canSwitch, choose } = useAppMode();
  const profileQuery = useCustomerProfile();

  const firstName = profileQuery.data?.profile?.first_name?.trim();
  const greeting = firstName ? `Hello, ${firstName}` : 'Your bookings';

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.titleCol}>
          <Text variant="heading">{greeting}</Text>
          {summaryLine(home) ? (
            <Text variant="bodySmall" tone="secondary">
              {summaryLine(home)}
            </Text>
          ) : null}
        </View>
      </View>
      <Button
        label="See all your bookings"
        variant="secondary"
        onPress={() => router.push('/bookings')}
      />
      {canSwitch ? (
        /*
          Only shown to somebody who actually has a venue to go back to. A
          confirmed customer has no staff side, and offering them a door to a
          place they cannot enter is worse than offering nothing.
        */
        <Button
          label="Switch to business dashboard"
          variant="secondary"
          onPress={() => choose('staff')}
        />
      ) : null}
    </View>
  );
}

/**
 * One line saying what is coming, or honestly saying nothing is.
 *
 * Deliberately not "You have 0 bookings": a count of nothing reads as a system
 * report rather than an answer, and the empty case is the first thing most new
 * customers will see.
 */
function summaryLine(home: CustomerHome): string | null {
  // Visits, not rows: a two-service visit is one thing coming up (web split-visit plan 6.8, G4).
  // Seen live, a two-service visit and one other booking read "3 bookings coming up".
  const count = home.upcoming_visit_count ?? home.upcoming_count;
  if (count === 0) {
    /*
      Says nothing rather than repeating the card below it. The next-booking
      card already reads "Nothing booked", and stacking a second sentence
      saying the same thing made an empty account look emptier than it is,
      especially once the venue history below gives them somewhere to go.
    */
    return null;
  }
  if (count === 1) {
    return 'One booking coming up.';
  }
  return `${count} bookings coming up.`;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  titleCol: { flex: 1, gap: spacing.xs },
});
