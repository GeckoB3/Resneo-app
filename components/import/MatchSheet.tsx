import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { TickRow, importStyles } from '@/components/import/ImportParts';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { formatPence } from '@/lib/format';
import {
  allAddons,
  choiceForTarget,
  choiceFromRef,
  matchTargets,
  targetOf,
  type ServiceChoice,
  type StepService,
} from '@/lib/import/services-step-copy';
import type { BookingReference, CatalogEntity } from '@/lib/import/types';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/**
 * Match one name from the file (web `MatchNameRow`): the service, with its option and the add-ons the
 * name includes, all in one sheet, because a phone will not show a sheet over a sheet. Anything but a
 * service is a calendar, session, class or room from a list. Mounted while open, so each name starts
 * from its own suggestion.
 */
export function MatchSheet({
  nameRef: ref,
  services,
  others,
  currency,
  saving,
  onMatch,
  onClose,
}: {
  nameRef: BookingReference;
  services: StepService[];
  others: CatalogEntity[];
  currency: string | null | undefined;
  saving: boolean;
  onMatch: (choice: ServiceChoice) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const isService = ref.reference_type === 'service';
  const targets = useMemo(() => (isService ? matchTargets(services) : others), [isService, services, others]);
  const [choice, setChoice] = useState<ServiceChoice | null>(() => choiceFromRef(ref));
  const value = isService ? targetOf(choice) : (choice?.id ?? '');
  const picked = targets.find((t) => t.id === value);
  const [picking, setPicking] = useState(!picked);
  const [query, setQuery] = useState('');
  const service = isService && choice?.kind === 'service' ? services.find((s) => s.id === choice.id) : undefined;
  const addons = service?.addons ?? [];
  const q = query.trim().toLowerCase();
  const shown = q ? targets.filter((t) => t.name.toLowerCase().includes(q)) : targets;
  const what = isService ? 'Service' : ref.reference_type === 'staff' ? 'Calendar' : 'Match to';
  const addonCount = allAddons(services).length;
  const tall = picking || (service?.options?.length ?? 0) + addons.length > 5;
  // The sheet pads its own sides unless it fills the screen.
  const inset = tall ? styles.inset : undefined;

  return (
    <Sheet visible onClose={saving ? () => undefined : onClose} fill={tall} maxHeight="88%" keyboardAvoidance="overlay">
      <View style={[styles.head, inset]}>
        <Text variant="heading">{`Match "${ref.raw_value}"`}</Text>
        {picking ? (
          <>
            <Text variant="bodySmall" tone="secondary">
              {isService ? (addonCount > 0 ? 'Choose a service or an add-on.' : 'Choose a service.') : 'Choose one.'}
            </Text>
            {targets.length > 8 ? (
              <Input placeholder="Search" value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none" accessibilityLabel="Search the list" />
            ) : null}
          </>
        ) : null}
      </View>

      {picking ? (
        <ScrollView style={styles.flex} contentContainerStyle={[styles.body, inset]} keyboardShouldPersistTaps="handled">
          {shown.map((t) => (
            <Row
              key={t.id}
              label={t.name}
              selected={t.id === value}
              onPress={() => {
                if (t.id !== value) setChoice(isService ? choiceForTarget(t.id) : { kind: 'service', id: t.id, variantId: null, addonIds: [] });
                setPicking(false);
                setQuery('');
              }}
            />
          ))}
          {shown.length === 0 ? (
            <Text variant="bodySmall" tone="secondary">
              {targets.length === 0 ? 'There is nothing to match to yet. Add it as new instead.' : 'Nothing matches that search.'}
            </Text>
          ) : null}
        </ScrollView>
      ) : (
        <ScrollView style={tall ? styles.flex : undefined} contentContainerStyle={[styles.body, inset]}>
          <View style={importStyles.between}>
            <View style={[styles.flex, importStyles.tight]}>
              <Text variant="caption" tone="secondary">
                {what}
              </Text>
              <Text variant="bodyMedium">{picked?.name ?? ''}</Text>
            </View>
            <Button label="Change" variant="secondary" size="sm" disabled={saving} accessibilityLabel={`Change the ${what.toLowerCase()}`} onPress={() => setPicking(true)} />
          </View>
          {service && (service.options?.length ?? 0) > 0 ? (
            <View style={importStyles.stack}>
              <Text variant="label">Option</Text>
              {service.options!.map((o) => (
                <Row
                  key={o.id}
                  label={o.name}
                  detail={[`${o.duration_minutes} min`, formatPence(o.price_pence, currency)].filter(Boolean).join(', ')}
                  selected={choice?.variantId === o.id}
                  onPress={() => setChoice((c) => c && { ...c, variantId: c.variantId === o.id ? null : o.id })}
                />
              ))}
            </View>
          ) : null}
          {addons.length > 0 ? (
            <View style={importStyles.tight}>
              <Text variant="label">Add-ons this name includes</Text>
              {addons.map((a) => (
                <TickRow
                  key={a.id}
                  label={[a.name, formatPence(a.price_pence, currency)].filter(Boolean).join(', ')}
                  checked={choice?.addonIds.includes(a.id) ?? false}
                  disabled={saving}
                  onChange={(on) => setChoice((c) => c && { ...c, addonIds: on ? [...c.addonIds, a.id] : c.addonIds.filter((x) => x !== a.id) })}
                />
              ))}
            </View>
          ) : null}
        </ScrollView>
      )}

      <View style={[styles.foot, inset, { borderTopColor: colors.border }]}>
        {!picking ? <Button label="Match" fullWidth disabled={!picked || !choice} loading={saving} onPress={() => choice && onMatch(choice)} /> : null}
        <Button label="Cancel" variant="secondary" fullWidth disabled={saving} onPress={onClose} />
      </View>
    </Sheet>
  );
}

function Row({ label, detail, selected, onPress }: { label: string; detail?: string; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.row,
        {
          borderColor: selected ? colors.brand : colors.border,
          backgroundColor: selected ? colors.brandSubtle : colors.surfaceRaised,
          opacity: pressed ? 0.7 : 1,
        },
      ]}>
      <Text variant="bodyMedium" style={styles.flex}>
        {label}
      </Text>
      {detail ? (
        <Text variant="bodySmall" tone="secondary">
          {detail}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inset: { paddingHorizontal: spacing.lg },
  head: { paddingBottom: spacing.sm, gap: spacing.sm },
  body: { paddingBottom: spacing.lg, gap: spacing.md },
  foot: { paddingTop: spacing.md, gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  row: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
