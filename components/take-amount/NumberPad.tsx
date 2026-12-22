import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { hapticSelect } from '@/lib/haptics';
import { PAD_KEYS, pressPadKey, type PadKey } from '@/lib/pos/take-amount/amount-entry';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

const DELETE_ICON = { ios: 'delete.left', android: 'backspace', web: 'backspace' } as const;

function keyLabel(key: PadKey): string {
  return key === 'back' ? 'Delete the last number' : key === '.' ? 'Point' : key;
}

/** The number pad for "Take an amount" (UX audit MO-2): 4, 5 is forty-five, and pence come after the point. */
export function NumberPad({ value, onChange, disabled = false }: { value: string; onChange: (text: string) => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.pad} accessibilityLabel="Number pad">
      {PAD_KEYS.map((key) => (
        <Pressable
          key={key}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={keyLabel(key)}
          accessibilityState={{ disabled }}
          onPress={() => {
            hapticSelect();
            onChange(pressPadKey(value, key));
          }}
          style={({ pressed }) => [
            styles.key,
            {
              backgroundColor: pressed ? colors.brandSubtle : colors.surface,
              borderColor: colors.border,
              opacity: disabled ? 0.5 : 1,
            },
          ]}>
          {key === 'back' ? (
            <SymbolView name={DELETE_ICON} size={24} tintColor={colors.text} />
          ) : (
            <Text variant="title">{key}</Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm },
  key: {
    width: '31.5%',
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
  },
});
