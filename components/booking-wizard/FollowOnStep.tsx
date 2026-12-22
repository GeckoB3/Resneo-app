import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { hapticSelect } from '@/lib/haptics';
import { FOLLOW_ON_VISIT_LIMIT, type FollowOnQuestion } from '@/lib/follow-ons/rules';
import { fonts, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** What a card shows about a service. */
export interface FollowOnServiceCard {
  name: string;
  durationMinutes: number | null;
  priceLabel: string;
  description: string | null;
}

/** One question as the step draws it. */
export interface FollowOnStepSection {
  question: FollowOnQuestion;
  /** The services to show, in the venue's order: picked here, or still to choose. */
  options: string[];
  /** The service in the visit that raised it, when a follow-on picked earlier did. */
  askedBecause: string | null;
}

type Props = {
  sections: FollowOnStepSection[];
  picks: Readonly<Record<string, readonly string[]>>;
  onToggle: (groupId: string, serviceId: string, single: boolean) => void;
  serviceCard: (serviceId: string) => FollowOnServiceCard;
  /** A choice that cannot be taken here, and why (staff-first: someone else does it). */
  optionState: (serviceId: string) => { disabled?: boolean; note?: string };
  /** The services in the visit so far, without the question on screen's own picks (web parity). */
  visitLabel: (currentGroupId: string) => string;
  /** Services in the visit with the picks so far. */
  visitCount: number;
  /** Leaves the step with the picks as they stand, after the last question. */
  onContinue: () => void;
};

/**
 * The follow-on step in the staff booking wizard (web follow-on plan 4.1 and 5): after the services
 * are ticked, the venue's questions one at a time (web, 16 Dec 2026), in the venue's order of its
 * follow-on groups, each with a card for each service it offers. A pick joins the visit as its own
 * service, and may raise a question of its own, asked in turn. Staff can always skip a question,
 * even one clients must answer online. Mirrors the web's `src/components/booking/FollowOnStep.tsx`
 * in its staff form, words included.
 */
export function FollowOnStep({
  sections,
  picks,
  onToggle,
  serviceCard,
  optionState,
  visitLabel,
  visitCount,
  onContinue,
}: Props) {
  const { colors } = useTheme();
  /** The questions shown so far, first to current: a pick may raise one that ranks earlier. */
  const [shown, setShown] = useState<string[]>([]);
  /** A Skip that cleared this question's picks: move on once the picks show it (the next questions may change). */
  const [skipping, setSkipping] = useState<string | null>(null);
  const visitFull = visitCount >= FOLLOW_ON_VISIT_LIMIT;
  const idOf = (sec: FollowOnStepSection) => sec.question.group.id;
  const live = shown.filter((id) => sections.some((sec) => idOf(sec) === id));
  const history = live.length > 0 ? live : sections[0] ? [idOf(sections[0])] : [];
  const at = history.length - 1;

  /** The first question not yet shown, or leave the step after the last. */
  const next = () => {
    const nextId = sections.map(idOf).find((id) => !history.includes(id));
    if (nextId) setShown([...history, nextId]);
    else onContinue();
  };
  useEffect(() => {
    if (!skipping || (picks[skipping]?.length ?? 0) > 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the cleared picks have arrived
    setSkipping(null);
    next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipping, picks]);

  const section = sections.find((sec) => idOf(sec) === history[at]);
  if (!section) return null;
  const skip = () => {
    const g = section.question.group;
    const had = picks[g.id] ?? [];
    if (had.length === 0) {
      next();
      return;
    }
    setSkipping(g.id);
    for (const serviceId of had) onToggle(g.id, serviceId, false);
  };
  const helper = section.question.group.required
    ? 'Clients booking online must choose one. You can skip it.'
    : section.question.group.selection_type === 'multi'
      ? 'Pick as many as you like. Each is booked as its own appointment.'
      : null;

  const visitLine = visitLabel(section.question.group.id);
  return (
    <View style={styles.container} testID="follow-on-step">
      {visitLine ? (
        <View style={[styles.visitLine, { borderColor: colors.brandBorder, backgroundColor: colors.brandSubtle }]}>
          <Text variant="bodySmall" tone="secondary">
            {`✓ ${visitLine}`}
          </Text>
        </View>
      ) : null}
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {(() => {
          const g = section.question.group;
          const single = g.selection_type === 'single';
          const groupPicks = new Set(picks[g.id] ?? []);
          return (
            <View key={g.id} testID={`follow-on-question-${g.id}`} style={styles.section}>
              {sections.length > 1 ? (
                <Text variant="caption" tone="muted" testID="follow-on-position">
                  {`Question ${at + 1} of ${sections.length}`}
                </Text>
              ) : null}
              {/* Staff are told what goes with it, never asked as the client is (web LV-7). */}
              <Text variant="heading">
                {`Add a service that goes with ${serviceCard(section.question.afterServiceId).name || 'this one'}`}
              </Text>
              {section.askedBecause ? (
                <Text variant="caption" tone="muted">
                  {`Asked because you added a ${section.askedBecause}.`}
                </Text>
              ) : null}
              {helper ? (
                <Text variant="caption" tone="muted">
                  {helper}
                </Text>
              ) : null}
              {visitFull && groupPicks.size === 0 ? (
                <View
                  accessibilityRole="alert"
                  style={[styles.notice, { borderColor: colors.warning, backgroundColor: colors.warningSurface }]}>
                  <Text variant="bodySmall">
                    {`Your visit already has ${FOLLOW_ON_VISIT_LIMIT} services, the most we can book together. Go back to remove one.`}
                  </Text>
                </View>
              ) : null}
              {section.options.map((serviceId) => {
                const card = serviceCard(serviceId);
                const checked = groupPicks.has(serviceId);
                const state = optionState(serviceId);
                const disabled = !checked && (Boolean(state.disabled) || visitFull);
                const meta = [card.durationMinutes ? `${card.durationMinutes} min` : null, state.note ?? null]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <Pressable
                    key={serviceId}
                    testID={`follow-on-option-${serviceId}`}
                    accessibilityRole={single ? 'radio' : 'checkbox'}
                    accessibilityState={{ checked, disabled }}
                    accessibilityLabel={card.name}
                    disabled={disabled}
                    onPress={() => {
                      hapticSelect();
                      onToggle(g.id, serviceId, single);
                    }}
                    style={({ pressed }) => [
                      styles.option,
                      {
                        backgroundColor: checked ? colors.surfaceRaised : colors.surface,
                        borderColor: checked ? colors.brand : colors.border,
                        opacity: disabled ? 0.5 : pressed ? 0.9 : 1,
                      },
                    ]}>
                    <View
                      style={[
                        single ? styles.radio : styles.check,
                        {
                          borderColor: checked ? colors.brand : colors.borderStrong,
                          backgroundColor: checked ? colors.brand : 'transparent',
                        },
                      ]}>
                      {checked ? <Text style={[styles.checkMark, { color: colors.onBrand }]}>✓</Text> : null}
                    </View>
                    <View style={styles.flexText}>
                      <Text variant="bodyMedium">{card.name}</Text>
                      {meta ? (
                        <Text variant="caption" tone="muted">
                          {meta}
                        </Text>
                      ) : null}
                      {card.description ? (
                        <Text variant="caption" tone="muted" numberOfLines={2}>
                          {card.description}
                        </Text>
                      ) : null}
                    </View>
                    {card.priceLabel ? <Text variant="label">{card.priceLabel}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          );
        })()}
      </ScrollView>
      <View style={styles.actions}>
        <View style={styles.action}>
          <Button
            label={at > 0 ? 'Back' : 'Skip'}
            variant="secondary"
            fullWidth
            onPress={at > 0 ? () => setShown(history.slice(0, -1)) : skip}
            testID={at > 0 ? 'follow-on-back' : 'follow-on-skip'}
          />
        </View>
        {at > 0 ? (
          <View style={styles.action}>
            <Button label="Skip" variant="secondary" fullWidth onPress={skip} testID="follow-on-skip" />
          </View>
        ) : null}
        <View style={styles.action}>
          <Button label="Continue" fullWidth onPress={next} testID="follow-on-continue" />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: spacing.md,
  },
  visitLine: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  scroll: {
    gap: spacing.lg,
    paddingBottom: spacing.base,
  },
  section: {
    gap: spacing.sm,
  },
  notice: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.base,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: {
    fontSize: 13,
    fontFamily: fonts.bold,
    lineHeight: 16,
  },
  flexText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  action: {
    flex: 1,
  },
});
