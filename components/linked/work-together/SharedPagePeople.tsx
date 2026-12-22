import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { VenuePicker, type PickedVenue } from '@/components/linked/VenuePicker';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { setupCopy } from '@/lib/linked/setup-copy';
import { cannotAsk, personKey, type SharedPagePerson } from '@/lib/linked/shared-page-people';
import { venueNotFoundLine } from '@/lib/linked/venue-where';
import { useBusinessInvitations, useCheckForSharedPage } from '@/lib/queries/useBusinessInvitations';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * "Who works with you?" (web `StartSharedPage`, part 2): businesses on ResNeo found by name, people
 * who are not on it yet by a first name, and everyone chosen so far. A business that cannot be asked
 * says why as it is picked, not after everything is filled in.
 */
export function SharedPagePeople({
  people,
  onChange,
  disabled,
}: {
  people: SharedPagePerson[];
  onChange: (next: SharedPagePerson[]) => void;
  disabled: boolean;
}) {
  const { colors } = useTheme();
  // Names only where the server can make the invitations they would need.
  const canInviteNew = useBusinessInvitations().data?.available === true;
  const check = useCheckForSharedPage();
  const [picking, setPicking] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = (person: SharedPagePerson) => {
    if (!people.some((p) => personKey(p) === personKey(person))) onChange([...people, person]);
  };

  const pick = (choice: PickedVenue) => {
    setPicking(false);
    setError(null);
    check.mutate(choice.slug, {
      onSuccess: (found) => {
        if (!found.found) {
          setError(venueNotFoundLine(undefined));
          return;
        }
        const why = cannotAsk(found);
        if (why) {
          setError(setupCopy('together.done.notInvited', { name: found.name, reason: why }));
          return;
        }
        add({
          kind: 'business',
          name: found.name,
          slug: found.slug,
          note: found.collective?.standing === 'no_payments' ? found.collective.reason : null,
        });
      },
      onError: (err) => setError(err instanceof ApiError ? err.message : setupCopy('app.together.checkFailed')),
    });
  };

  const addNew = () => {
    if (!newName.trim()) {
      setError(setupCopy('businessInvite.name.missing'));
      return;
    }
    setError(null);
    add({ kind: 'new', name: newName.trim() });
    setNewName('');
  };

  return (
    <View style={styles.root}>
      <View style={styles.way}>
        <Text variant="label">{setupCopy('together.start.addExisting')}</Text>
        <Button
          label={setupCopy(check.isPending ? 'app.together.checking' : 'app.together.find')}
          variant="secondary"
          fullWidth
          loading={check.isPending}
          disabled={disabled || check.isPending}
          onPress={() => setPicking(true)}
        />
      </View>
      {canInviteNew ? (
        <View style={styles.way}>
          <Input
            label={setupCopy('together.start.addNew')}
            placeholder={setupCopy('together.start.addNewPlaceholder')}
            value={newName}
            onChangeText={(v) => {
              setNewName(v);
              setError(null);
            }}
            maxLength={80}
            autoCapitalize="words"
            autoComplete="off"
            autoCorrect={false}
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={addNew}
          />
          <Button label={setupCopy('together.start.add')} variant="secondary" fullWidth disabled={disabled} onPress={addNew} />
        </View>
      ) : null}
      {error ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      {people.length > 0 ? (
        <View
          accessibilityLabel={setupCopy('together.start.listLabel')}
          style={[styles.list, { borderColor: colors.border }]}
          testID="shared-page-people"
        >
          {people.map((person, i) => (
            <View
              key={personKey(person)}
              style={[styles.person, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null]}
            >
              <View style={styles.flex1}>
                <Text variant="bodyMedium">{person.name}</Text>
                <Text variant="caption" tone="secondary">
                  {setupCopy(person.kind === 'business' ? 'together.start.onResneo' : 'together.start.notOnResneo')}
                </Text>
                {person.kind === 'business' && person.note ? (
                  <Text variant="caption" color={colors.warning}>
                    {person.note}
                  </Text>
                ) : null}
              </View>
              <Button
                label={setupCopy('together.start.remove')}
                accessibilityLabel={setupCopy('together.start.removeAria', { name: person.name })}
                variant="ghost"
                size="sm"
                disabled={disabled}
                onPress={() => onChange(people.filter((p) => personKey(p) !== personKey(person)))}
              />
            </View>
          ))}
        </View>
      ) : (
        <Text variant="bodySmall" tone="secondary">
          {setupCopy('together.start.listEmpty')}
        </Text>
      )}

      <Sheet visible={picking} onClose={() => setPicking(false)} maxHeight="92%" fill>
        {picking ? <VenuePicker forSharedPage onBack={() => setPicking(false)} onPick={pick} /> : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  way: { gap: spacing.sm },
  list: { borderWidth: 1, borderRadius: radius.card },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  flex1: { flex: 1, minWidth: 0 },
});
