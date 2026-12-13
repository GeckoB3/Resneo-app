import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CalendarChips } from '@/components/import/CalendarChips';
import { TickRow, importStyles } from '@/components/import/ImportParts';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import type { CreateDraft } from '@/lib/import/references';
import { addonOfWords, developmentWords } from '@/lib/import/services-step-copy';
import type { CatalogEntity } from '@/lib/import/types';
import { spacing } from '@/theme/index';

type Props = {
  draft: CreateDraft;
  calendars: CatalogEntity[];
  /** Staff in the file have no calendar yet, so the list of calendars is not complete. */
  staffToMatch: boolean;
  symbol: string;
  busy: boolean;
  saving: boolean;
  onDraft: (draft: CreateDraft) => void;
  onAdd: () => void;
  /** The full service form, for options, development time and deposits. */
  onFullForm: () => void;
};

/** A new service in a few boxes (web `NewServiceForm`). Used wherever the import adds one. */
export function NewServiceForm({ draft, calendars, staffToMatch, symbol, busy, saving, onDraft, onAdd, onFullForm }: Props) {
  return (
    <View style={importStyles.stack}>
      <Input label="Name" value={draft.name} onChangeText={(name) => onDraft({ ...draft, name })} />
      <View style={styles.pair}>
        <Input
          label="Length (minutes)"
          value={draft.duration}
          keyboardType="number-pad"
          placeholder="60"
          containerStyle={styles.flex}
          onChangeText={(duration) => onDraft({ ...draft, duration })}
        />
        <Input
          label={`Price (${symbol})`}
          value={draft.price}
          keyboardType="decimal-pad"
          placeholder="0.00"
          containerStyle={styles.flex}
          onChangeText={(price) => onDraft({ ...draft, price })}
        />
      </View>
      {draft.addonOf && draft.addonOf.length > 0 ? (
        <TickRow label={addonOfWords(draft.addonOf)} checked={Boolean(draft.asAddon)} onChange={(asAddon) => onDraft({ ...draft, asAddon })} />
      ) : null}
      {!draft.asAddon && developmentWords(draft.processing, Number.parseInt(draft.duration, 10) || 0) ? (
        <Text variant="caption" tone="secondary">
          {developmentWords(draft.processing, Number.parseInt(draft.duration, 10) || 0)}
        </Text>
      ) : null}
      {!draft.asAddon ? (
        <CalendarChips calendars={calendars} chosen={draft.calendarIds} staffToMatch={staffToMatch} onChange={(calendarIds) => onDraft({ ...draft, calendarIds })} />
      ) : null}
      <Button label="Add" loading={saving} disabled={busy || !draft.name.trim()} onPress={onAdd} />
      <View style={importStyles.tight}>
        <Text variant="caption" tone="secondary">
          Need options, development time or a deposit?
        </Text>
        <Button label="Use the full service form" variant="secondary" size="sm" disabled={busy} onPress={onFullForm} style={styles.start} />
      </View>
    </View>
  );
}

/** The same, keeping what is typed until it is added. */
export function NewServiceDraft({
  first,
  onAdd,
  onFullForm,
  ...rest
}: Omit<Props, 'draft' | 'onDraft' | 'onAdd' | 'onFullForm'> & { first: CreateDraft; onAdd: (draft: CreateDraft) => void; onFullForm: (draft: CreateDraft) => void }) {
  const [draft, setDraft] = useState(first);
  return <NewServiceForm {...rest} draft={draft} onDraft={setDraft} onAdd={() => onAdd(draft)} onFullForm={() => onFullForm(draft)} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  pair: { flexDirection: 'row', gap: spacing.sm },
});
