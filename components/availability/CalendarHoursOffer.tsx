/**
 * After the business was opened for longer, the offer to open its calendars for longer too (UX audit
 * AS-4; the web's `components/scheduling/HoursOffer.tsx`). Clients can book only where the two
 * overlap, so "Hours saved" on its own meant no new times. Nothing changes until the button is
 * pressed, and a calendar whose shorter hours look like a choice is never ticked for you.
 */
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import {
  calendarOfferCopy,
  extensionLines,
  listText,
  openCalendarsLabel,
  type CalendarOffer,
} from '@/lib/calendar/hours-offer';
import { hapticSelect, hapticSuccess, hapticWarning } from '@/lib/haptics';
import { useOpenCalendarsForLonger } from '@/lib/queries/useOpenCalendarsForLonger';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

type Props = {
  /** Worked out from the save. Read once: the roster refreshes underneath as calendars are opened. */
  offers: readonly CalendarOffer[];
  /** How many calendars the business has: with one, it is simply "your calendar". */
  total: number;
  onDismiss: () => void;
};

export function CalendarHoursOffer({ offers: given, total: givenTotal, onDismiss }: Props) {
  const { colors } = useTheme();
  const router = useRouter();
  const open = useOpenCalendarsForLonger();
  const [{ offers, total }] = useState({ offers: given, total: givenTotal });
  const [ticked, setTicked] = useState<ReadonlySet<string>>(
    () => new Set(given.filter((o) => !o.looksIntended && !o.plannedAhead).map((o) => o.id)),
  );
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  const left = offers.filter((o) => !saved.has(o.id));
  const copy = calendarOfferCopy(left, total);
  const savedNames = offers.filter((o) => saved.has(o.id)).map((o) => o.name);
  const chosen = left.filter((o) => ticked.has(o.id));

  // After a save, a calendar left unticked was a choice: only a failure keeps the question open.
  if (savedNames.length > 0 && !error) {
    const who = total === 1 ? 'Your calendar is' : `${listText(savedNames)} ${savedNames.length === 1 ? 'is' : 'are'}`;
    return (
      <View
        accessibilityRole="alert"
        style={[styles.card, { backgroundColor: colors.successSurface, borderColor: colors.success }]}>
        <Text variant="bodySmall">{`Done. ${who} open for your longer hours, so clients can book them.`}</Text>
        <Button label="Close" size="sm" variant="secondary" onPress={onDismiss} style={styles.start} />
      </View>
    );
  }
  if (!copy) return null;

  async function apply() {
    setError(null);
    try {
      const result = await open.mutateAsync(chosen);
      setSaved((prev) => new Set([...prev, ...result.saved]));
      if (result.failed.length > 0) {
        hapticWarning();
        setTicked(new Set(result.failed.map((f) => f.id)));
        setError(result.failed.map((f) => `${f.name}: ${f.message}`).join(' '));
      } else {
        hapticSuccess();
      }
    } catch (e) {
      hapticWarning();
      setError(e instanceof ApiError ? e.message : 'We could not change those hours. Please try again.');
    }
  }

  function toggle(id: string) {
    hapticSelect();
    setTicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  const row = (offer: CalendarOffer) => {
    if (offer.plannedAhead) {
      return (
        <View key={offer.id} style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.rowText}>
            <Text variant="bodyMedium">{offer.name}</Text>
            <Text variant="caption" tone="secondary">
              These hours are planned ahead, so change them there.
            </Text>
            <Button
              label="Open calendar hours"
              size="sm"
              variant="ghost"
              onPress={() => router.push({ pathname: '/availability', params: { tab: 'hours' } } as Href)}
              style={styles.start}
            />
          </View>
        </View>
      );
    }
    const checked = ticked.has(offer.id);
    const title = total === 1 ? 'Open my calendar for longer too' : offer.name;
    const lines = extensionLines(offer.days);
    return (
      <Pressable
        key={offer.id}
        accessibilityRole="checkbox"
        accessibilityState={{ checked, disabled: open.isPending }}
        accessibilityLabel={[title, ...lines].join('. ')}
        disabled={open.isPending}
        onPress={() => toggle(offer.id)}
        style={[styles.row, { backgroundColor: colors.surface, borderColor: checked ? colors.brand : colors.border }]}>
        <View
          style={[
            styles.check,
            {
              borderColor: checked ? colors.brand : colors.borderStrong,
              backgroundColor: checked ? colors.brand : 'transparent',
            },
          ]}>
          {checked ? (
            <Text variant="caption" color={colors.onBrand}>
              ✓
            </Text>
          ) : null}
        </View>
        <View style={styles.rowText}>
          <Text variant="bodyMedium">{title}</Text>
          {lines.map((line) => (
            <Text key={line} variant="caption" tone="secondary">
              {line}
            </Text>
          ))}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      <Text variant="bodyMedium" accessibilityRole="alert">
        {copy.message}
      </Text>
      {left.filter((o) => !o.looksIntended).map(row)}
      {copy.gentle ? <Text variant="bodySmall">{copy.gentle}</Text> : null}
      {left.filter((o) => o.looksIntended).map(row)}
      {error ? (
        <Text variant="bodySmall" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {left.some((o) => !o.plannedAhead) ? (
        <Button
          label={error ? 'Try again' : openCalendarsLabel(chosen, total)}
          loading={open.isPending}
          disabled={chosen.length === 0}
          onPress={() => void apply()}
          fullWidth
        />
      ) : null}
      <Button label="Leave as they are" variant="ghost" disabled={open.isPending} onPress={onDismiss} fullWidth />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: spacing.base,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    minHeight: 44,
  },
  rowText: { flex: 1, gap: 2 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  start: { alignSelf: 'flex-start' },
});
