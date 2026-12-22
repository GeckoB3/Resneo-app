/**
 * "Share one booking page" on one screen (web `StartSharedPage`; UX audit CO-6): what it is called,
 * who to ask, what everyone will be able to see and do, and send. The access a shared booking page
 * needs is set for them; nothing here asks about permissions beyond saying plainly what they are.
 */
import { Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChoiceRow } from '@/components/linked/setup/ChoiceRow';
import { CollectiveNameStep, useCollectiveAddress } from '@/components/linked/setup/CreateSteps';
import { SharedPagePeople } from '@/components/linked/work-together/SharedPagePeople';
import { StartedSharedPage } from '@/components/linked/work-together/StartedSharedPage';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useLeaveGuard } from '@/components/ui/DiscardGuard';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { setupCopy } from '@/lib/linked/setup-copy';
import type { SharedPagePerson } from '@/lib/linked/shared-page-people';
import { useStartCollective } from '@/lib/queries/useBusinessInvitations';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useVenueContext } from '@/providers/VenueProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { StartedCollective } from '@/types/business-invitations';

const header = <Stack.Screen options={{ title: setupCopy('together.page.title') }} />;

function Part({ n, title, help, children }: { n: number; title: string; help?: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Card style={styles.part}>
      <View style={styles.partHead}>
        <View style={[styles.number, { backgroundColor: colors.brandSubtle }]}>
          <Text variant="label" tone="brand">
            {String(n)}
          </Text>
        </View>
        <Text variant="subheading" accessibilityRole="header" style={styles.flex1}>
          {title}
        </Text>
      </View>
      {help ? (
        <Text variant="bodySmall" tone="secondary">
          {help}
        </Text>
      ) : null}
      {children}
    </Card>
  );
}

export default function StartSharedPageScreen() {
  const { colors } = useTheme();
  const { venue } = useVenueContext();
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  const start = useStartCollective();
  const [name, setName] = useState('');
  const address = useCollectiveAddress(name);
  const [people, setPeople] = useState<SharedPagePerson[]>([]);
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState<StartedCollective | null>(null);
  const guard = useLeaveGuard({
    dirty: started === null && (name.trim() !== '' || people.length > 0),
    title: 'Leave without inviting anyone?',
    message: 'Nothing has been created or sent yet.',
    discardLabel: 'Leave',
    keepLabel: 'Keep going',
  });

  if (!staffQuery.isLoading && !isAdmin) {
    return (
      <Screen>
        {header}
        <EmptyState title="Admins only" message="Only business admins can start a shared booking page." />
      </Screen>
    );
  }

  if (started) {
    return (
      <Screen scroll padded={false} contentContainerStyle={styles.content}>
        {header}
        <StartedSharedPage started={started} />
      </Screen>
    );
  }

  // The button always answers: what is missing is said beside it, not hidden behind a dead button.
  const missing =
    name.trim().length < 2
      ? setupCopy('together.start.needName')
      : address.state !== 'free'
        ? setupCopy('together.start.needAddress')
        : people.length === 0
          ? setupCopy('together.start.listEmpty')
          : !understood
            ? setupCopy('together.start.needAck')
            : null;

  const send = () => {
    if (start.isPending) return;
    if (missing) {
      setError(missing);
      return;
    }
    setError(null);
    start.mutate(
      {
        name: name.trim(),
        slug: address.slug,
        businesses: people.flatMap((p) => (p.kind === 'business' ? [p.slug] : [])),
        people: people.flatMap((p) => (p.kind === 'new' ? [p.name] : [])),
        access_understood: true,
      },
      {
        onSuccess: setStarted,
        onError: (err) => setError(err instanceof ApiError ? err.message : setupCopy('together.start.failed')),
      },
    );
  };

  return (
    <Screen scroll keyboardAvoiding padded={false} contentContainerStyle={styles.content}>
      {header}
      <Part n={1} title={setupCopy('together.start.nameStep')}>
        <CollectiveNameStep
          venueName={venue?.name ?? 'Your business'}
          name={name}
          onChangeName={(v) => {
            setName(v);
            setError(null);
          }}
          slug={address.slug}
          addressState={address.state}
          onChangeAddress={(v) => {
            address.change(v);
            setError(null);
          }}
          onRecheckAddress={address.recheck}
          disabledReason={null}
        />
      </Part>

      <Part n={2} title={setupCopy('together.start.peopleStep')} help={setupCopy('together.start.peopleHelp')}>
        <SharedPagePeople
          people={people}
          disabled={start.isPending}
          onChange={(next) => {
            setPeople(next);
            setError(null);
          }}
        />
      </Part>

      <Part n={3} title={setupCopy('together.start.accessStep')}>
        {(['1', '2', '3', '4'] as const).map((n) => (
          <Text key={n} variant="bodySmall" tone="secondary">
            {`• ${setupCopy(`together.start.access.${n}`)}`}
          </Text>
        ))}
        <ChoiceRow
          kind="checkbox"
          selected={understood}
          disabled={start.isPending}
          title={setupCopy('together.start.ack')}
          onPress={() => {
            setUnderstood((v) => !v);
            setError(null);
          }}
        />
      </Part>

      {error ? (
        <View style={[styles.error, { backgroundColor: colors.dangerSurface }]}>
          <Text variant="bodySmall" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {error}
          </Text>
        </View>
      ) : null}
      <Button
        label={setupCopy('together.start.send')}
        size="lg"
        fullWidth
        loading={start.isPending}
        disabled={start.isPending}
        onPress={send}
      />
      {guard.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: spacing['3xl'],
    gap: spacing.lg,
  },
  part: { gap: spacing.md },
  partHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  number: { width: 28, height: 28, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  error: { borderRadius: radius.md, padding: spacing.md },
  flex1: { flex: 1, minWidth: 0 },
});
