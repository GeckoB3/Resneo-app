import { View } from 'react-native';

import { importStyles } from '@/components/import/ImportParts';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { NO_CALENDARS_YET, OFFERED_BY, STAFF_FIRST_NOTE } from '@/lib/import/services-step-copy';
import type { CatalogEntity } from '@/lib/import/types';

/** Which calendars a new service is offered on (web `CalendarTicks`). They start from who the file books for it. */
export function CalendarChips({
  calendars,
  chosen,
  staffToMatch,
  onChange,
}: {
  calendars: CatalogEntity[];
  chosen: string[];
  /** Staff in the file have no calendar yet, so the list is not complete. */
  staffToMatch: boolean;
  onChange: (ids: string[]) => void;
}) {
  // With one calendar there is nothing to choose: the service goes on it.
  if (calendars.length === 1 && !staffToMatch) return null;
  return (
    <View style={importStyles.tight}>
      <Text variant="caption" tone="secondary">
        {OFFERED_BY}
      </Text>
      {calendars.length === 0 ? (
        <Text variant="bodySmall" tone="secondary">
          {NO_CALENDARS_YET}
        </Text>
      ) : (
        <View style={importStyles.row}>
          {calendars.map((c) => {
            const on = chosen.includes(c.id);
            return <Chip key={c.id} label={on ? `✓ ${c.name}` : c.name} selected={on} onPress={() => onChange(on ? chosen.filter((id) => id !== c.id) : [...chosen, c.id])} />;
          })}
        </View>
      )}
      {staffToMatch && calendars.length > 0 ? (
        <Text variant="caption" tone="secondary">
          {STAFF_FIRST_NOTE}
        </Text>
      ) : null}
    </View>
  );
}
