import type { StyleProp, TextStyle } from 'react-native';

import { Text } from '@/components/ui/Text';
import type { ColumnHoursLabel } from '@/lib/calendar/column-hours-label';

/**
 * The hours line in a diary column header (AP-14): the bookable hours, "Closed", or "Closed
 * (outside business hours)". When the calendar's own hours differ from the business's, a screen
 * reader hears both (the web's tooltip); the line itself stays one line in the fixed header.
 */
export function ColumnHours({
  hours,
  style,
  muted,
}: {
  hours: ColumnHoursLabel;
  style?: StyleProp<TextStyle>;
  muted?: boolean;
}) {
  return (
    <Text
      variant="caption"
      tone={muted ? 'muted' : undefined}
      numberOfLines={1}
      accessibilityLabel={hours.title ? `${hours.label}. ${hours.title}` : hours.label}
      style={style}>
      {hours.label}
    </Text>
  );
}
