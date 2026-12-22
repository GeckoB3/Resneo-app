import { useRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { useSheetKeyboardScroll } from '@/components/bookings/sheet-scroll-context';

/**
 * A wizard step's scroll body that holds text fields.
 *
 * The wizard lives on a plain `Screen` (no `keyboardAvoiding`) and the app runs edge-to-edge, so
 * nothing built-in lifts a field off the soft keyboard on Android (see the note in
 * sheet-scroll-context.tsx). The keyboard overlays the body, the content is padded by its height,
 * and the focused field is lifted by only its overlap.
 */
export function WizardFormScroll({
  children,
  contentStyle,
  testID,
}: {
  children: ReactNode;
  /** Gap and padding of the content. */
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const scrollRef = useRef<ScrollView>(null);
  const { onScroll, onLayout, onContentSizeChange, spacerStyle } = useSheetKeyboardScroll(scrollRef);
  return (
    <ScrollView
      ref={scrollRef}
      testID={testID}
      style={styles.flex}
      contentContainerStyle={styles.grow}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onScroll={onScroll}
      onLayout={onLayout}
      onContentSizeChange={onContentSizeChange}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}>
      <Animated.View style={[contentStyle, spacerStyle]}>{children}</Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
});
