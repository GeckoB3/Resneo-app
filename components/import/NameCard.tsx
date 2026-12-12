import { View } from 'react-native';

import { importStyles } from '@/components/import/ImportParts';
import { NewServiceForm } from '@/components/import/NewServiceForm';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import { createLabelFor, type CreateDraft } from '@/lib/import/references';
import type { BookingReference, CatalogEntity } from '@/lib/import/types';

/** One name from the file still to place: match it, add it as new, or skip it (web `MatchNameRow`). */
export function NameCard({
  nameRef: ref,
  detail,
  suggested,
  symbol,
  busy,
  saving,
  draft,
  calendars,
  staffToMatch,
  onDraft,
  onToggleCreate,
  onMatch,
  onCreate,
  onFullForm,
  onSkip,
  onKeep,
}: {
  nameRef: BookingReference;
  detail: string;
  suggested: boolean;
  symbol: string;
  busy: boolean;
  saving: boolean;
  /** Open while it is being added as new. */
  draft: CreateDraft | null;
  calendars: CatalogEntity[];
  staffToMatch: boolean;
  onDraft: (draft: CreateDraft) => void;
  onToggleCreate: () => void;
  onMatch: () => void;
  onCreate: (draft: CreateDraft) => void;
  /** The full service form, for options, development time and deposits. */
  onFullForm: (draft: CreateDraft) => void;
  onSkip: () => void;
  /** A decided name opened again with Change closes as it was. */
  onKeep: () => void;
}) {
  const createLabel = createLabelFor(ref.reference_type);
  const isService = ref.reference_type === 'service';
  return (
    <Card padded testID={`import-ref-${ref.id}`}>
      <View style={importStyles.stack}>
        <View style={importStyles.tight}>
          <Text variant="bodyMedium">{ref.raw_value}</Text>
          <Text variant="bodySmall" tone="secondary">
            {detail}
          </Text>
        </View>
        <View style={importStyles.row}>
          <Button
            label="Match"
            size="sm"
            variant={suggested || !createLabel ? 'primary' : 'secondary'}
            disabled={busy}
            accessibilityLabel={`Match ${ref.raw_value}`}
            onPress={onMatch}
          />
          {createLabel ? (
            <Button
              label={createLabel}
              size="sm"
              variant={suggested || draft ? 'secondary' : 'primary'}
              disabled={busy}
              accessibilityLabel={`${createLabel}: ${ref.raw_value}`}
              accessibilityState={{ expanded: draft !== null, disabled: busy }}
              onPress={onToggleCreate}
            />
          ) : null}
          <Button label="Skip" size="sm" variant="ghost" disabled={busy} accessibilityLabel={`Skip ${ref.raw_value}`} onPress={onSkip} />
          {ref.is_resolved ? (
            <Button label="Keep as it is" size="sm" variant="ghost" disabled={busy} accessibilityLabel={`Keep ${ref.raw_value} as it is`} onPress={onKeep} />
          ) : null}
        </View>
        {draft && isService ? (
          <NewServiceForm
            draft={draft}
            calendars={calendars}
            staffToMatch={staffToMatch}
            symbol={symbol}
            busy={busy}
            saving={saving}
            onDraft={onDraft}
            onAdd={() => onCreate(draft)}
            onFullForm={() => onFullForm(draft)}
          />
        ) : null}
        {draft && !isService ? (
          <View style={importStyles.stack}>
            <Input label="Name" value={draft.name} onChangeText={(name) => onDraft({ ...draft, name })} />
            <Text variant="caption" tone="secondary">
              Adds a bookable calendar with default working hours. You can change them later under Calendars.
            </Text>
            <Button label="Add" loading={saving} disabled={busy || !draft.name.trim()} onPress={() => onCreate(draft)} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}
