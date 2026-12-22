import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChoiceRow } from '@/components/linked/setup/ChoiceRow';
import { Text } from '@/components/ui/Text';
import { formatVenueList } from '@/lib/collective-area/copy';
import { joinLinkStateWords } from '@/lib/linked/join-links';
import { setupCopy, type SetupCopyId } from '@/lib/linked/setup-copy';
import { minTouchTarget, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { JoinConsents, JoinPreview, LinkNeed } from '@/types/collectives';

/**
 * What joining a collective means, in three short blocks (UX audit CO-12): what stays yours, what
 * changes, and what the others can see. One line each, with the detail behind "Read more". It was
 * seven long points, up to three warnings and a section on links, all at once, on a phone.
 *
 * The warnings stay in the open: each is about this business and has something to do about it.
 * Shared by the join sheet and the review sheet, so both read the same words.
 */
export function JoinMeansStep({ preview, host, collective }: { preview: JoinPreview; host: string; collective: string }) {
  const { colors } = useTheme();
  const locked = preview.locked_services ?? [];
  const words = { host, collective };
  const point = (id: SetupCopyId) => (
    <Text key={id} variant="bodySmall" tone="secondary">
      {`• ${setupCopy(id, words)}`}
    </Text>
  );
  return (
    <View style={styles.section}>
      <Text variant="bodyMedium">{setupCopy('join.step.means')}</Text>
      <MeansBlock
        icon={{ ios: 'lock.fill', android: 'lock', web: 'lock' }}
        title={setupCopy('join.yours.title')}
        line={setupCopy('join.yours.body')}
        testID="join-block-yours"
      >
        {point('join.means.4')}
        {point('join.means.2')}
        {locked.length > 0 ? (
          <Text variant="bodySmall" tone="secondary">
            {`• ${setupCopy('join.means.locked', { host, services: formatVenueList(locked, 5) })}`}
          </Text>
        ) : null}
        {point('join.means.3')}
        {point('join.means.7')}
      </MeansBlock>
      <MeansBlock
        icon={{ ios: 'arrow.triangle.2.circlepath', android: 'sync', web: 'sync' }}
        title={setupCopy('join.changes.title')}
        line={setupCopy('join.changes.body', words)}
        testID="join-block-changes"
      >
        {point('join.means.5')}
        {point('join.means.1')}
        {point('join.means.6')}
      </MeansBlock>
      <MeansBlock
        icon={{ ios: 'eye.fill', android: 'visibility', web: 'visibility' }}
        title={setupCopy('join.seen.title')}
        line={setupCopy('join.seen.body', words)}
        testID="join-block-seen"
      >
        <JoinLinksDisclosure links={preview.links} collective={collective} />
      </MeansBlock>
      {preview.other_models ? (
        <Text variant="caption" color={colors.warning}>
          {setupCopy('bm.join.otherModels', { modelList: preview.other_models, collective })}
        </Text>
      ) : null}
      {preview.warnings.no_stripe_paid_services > 0 ? (
        <Text variant="caption" color={colors.warning}>
          {setupCopy('join.warn.noStripe', { count: preview.warnings.no_stripe_paid_services })}
        </Text>
      ) : null}
      {preview.warnings.form_services > 0 && preview.warnings.forms_off ? (
        <Text variant="caption" color={colors.warning}>
          {setupCopy('join.warn.formsOn', { collective })}
        </Text>
      ) : null}
    </View>
  );
}

function MeansBlock({
  icon,
  title,
  line,
  testID,
  children,
}: {
  icon: SymbolViewProps['name'];
  title: string;
  line: string;
  testID: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const toggle = setupCopy(open ? 'join.readLess' : 'join.readMore');
  return (
    <View testID={testID} style={[styles.block, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View style={[styles.icon, { backgroundColor: colors.brandSubtle }]}>
        <SymbolView name={icon} tintColor={colors.brand} size={18} />
      </View>
      <View style={styles.blockBody}>
        <Text variant="bodyMedium" accessibilityRole="header">
          {title}
        </Text>
        <Text variant="bodySmall">{line}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${toggle}: ${title}`}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((v) => !v)}
          style={styles.toggle}
        >
          <Text variant="label" tone="brand">
            {toggle}
          </Text>
        </Pressable>
        {open ? <View style={styles.more}>{children}</View> : null}
      </View>
    </View>
  );
}

/**
 * Which links joining makes (CQ-08; web `JoinLinksDisclosure`, 2026-10-29): joining links the venue
 * with every venue in the collective, at full access both ways, and those links stay after it leaves.
 * Each venue is named, host first, with where the link stands, then what each venue's team can do,
 * and that the links last. Shown whatever state the links are in, so a venue already linked with
 * everyone still reads what it is agreeing to.
 */
export function JoinLinksDisclosure({ links, collective }: { links: LinkNeed[] | undefined; collective: string }) {
  const { colors } = useTheme();
  const heading = setupCopy('join.links.heading');
  const venues = [...(links ?? [])].sort((a, b) => Number(b.is_host) - Number(a.is_host));
  return (
    <View
      accessibilityLabel={heading}
      testID="join-links-disclosure"
      style={[styles.card, { borderColor: colors.brand, backgroundColor: colors.brandSubtle }]}
    >
      <Text variant="label">{heading}</Text>
      {venues.map((need) => (
        <View key={need.venue_id} style={styles.group}>
          <Text variant="bodySmall" style={styles.strong}>
            {need.venue_name}
          </Text>
          <Text variant="caption" tone="secondary">
            {joinLinkStateWords(need.state)}
          </Text>
        </View>
      ))}
      <Text variant="bodySmall">{setupCopy('join.links.intro', { collective })}</Text>
      {(['join.links.can.see', 'join.links.can.book', 'join.links.can.reports'] as const).map((id) => (
        <Text key={id} variant="bodySmall">
          {`• ${setupCopy(id)}`}
        </Text>
      ))}
      <Text variant="bodySmall">{setupCopy('join.links.same')}</Text>
      <Text variant="bodySmall" style={styles.strong}>
        {setupCopy('join.links.lasts', { collective })}
      </Text>
    </View>
  );
}

export const NO_CONSENTS: JoinConsents = { shared_booking_page: false, client_details: false };

/** Both ticks are on, so the business may join. */
export function bothConsented(consents: JoinConsents): boolean {
  return consents.shared_booking_page && consents.client_details;
}

/**
 * The two ticks before joining (CO-12): one for the shared booking page, one for client details. It
 * was one sentence of 75 words with the most serious part in the middle of it.
 */
export function JoinConsentTicks({
  value,
  onChange,
  venue,
  host,
  collective,
}: {
  value: JoinConsents;
  onChange: (next: JoinConsents) => void;
  venue: string;
  host: string;
  collective: string;
}) {
  const words = { venue, host, collective };
  return (
    <View style={styles.section}>
      <Text variant="bodyMedium">{setupCopy('join.consent.legend')}</Text>
      <ChoiceRow
        kind="checkbox"
        selected={value.shared_booking_page}
        title={setupCopy('join.consent.page', words)}
        onPress={() => onChange({ ...value, shared_booking_page: !value.shared_booking_page })}
      />
      <ChoiceRow
        kind="checkbox"
        selected={value.client_details}
        title={setupCopy('join.consent.clients', words)}
        onPress={() => onChange({ ...value, client_details: !value.client_details })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  block: { flexDirection: 'row', gap: spacing.md, borderWidth: 1, borderRadius: radius.card, padding: spacing.md },
  icon: { width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  blockBody: { flex: 1, minWidth: 0, gap: spacing.xxs },
  toggle: { minHeight: minTouchTarget, justifyContent: 'center', alignSelf: 'flex-start' },
  more: { gap: spacing.sm },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  group: { gap: spacing.xs },
  strong: { fontWeight: '600' },
});
