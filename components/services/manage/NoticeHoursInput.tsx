import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Input } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import {
  defaultNoticeUnit,
  noticeFieldText,
  noticeHoursTextFromField,
  noticeHoursTextOnUnitSwitch,
  type NoticeUnit,
} from '@/lib/services/booking-window-limits';
import { spacing } from '@/theme/index';

const UNIT_OPTIONS: { value: NoticeUnit; label: string }[] = [
  { value: 'hours', label: 'Hours' },
  { value: 'days', label: 'Days' },
];

/**
 * A notice length typed in hours or whole days and kept in hours (owner, 1 Dec 2026, BS-10), as the
 * web's service form does. It opens in days when the saved hours are a whole number of days.
 */
export function NoticeHoursInput({
  label,
  helper,
  hoursText,
  onChangeHoursText,
  testID,
}: {
  label: string;
  helper?: string;
  hoursText: string;
  onChangeHoursText: (hoursText: string) => void;
  testID?: string;
}) {
  const [unit, setUnit] = useState<NoticeUnit>(() => defaultNoticeUnit(Number(hoursText)));
  return (
    <View style={styles.stack}>
      <Input
        label={`${label} (${unit})`}
        helper={helper}
        value={noticeFieldText(hoursText, unit)}
        onChangeText={(typed) => onChangeHoursText(noticeHoursTextFromField(typed, unit))}
        keyboardType="number-pad"
        testID={testID}
      />
      <Segmented
        options={UNIT_OPTIONS}
        value={unit}
        onChange={(next) => {
          setUnit(next);
          onChangeHoursText(noticeHoursTextOnUnitSwitch(hoursText, next));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.xs },
});
