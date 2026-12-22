import { useEffect, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  View,
  type DimensionValue,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { DiscardQuestion, type DiscardCopy } from '@/components/ui/DiscardQuestion';
import { useKeyboardInset } from '@/components/ui/useKeyboardInset';
import { useReduceMotion } from '@/lib/motion';
import { requestClientBack } from '@/lib/ui/client-facing';
import { useOverlayOpen } from '@/lib/ui/open-overlays';
import { SheetToastHost } from '@/providers/ToastHost';
import { SHEET_MAX_WIDTH, useContentMaxWidth } from '@/lib/responsive';
import { AppLockCover } from '@/providers/AppLockProvider';
import { clientColors, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** Drag the handle/header down past this many points to dismiss the sheet. */
const DISMISS_DISTANCE = 96;
/** …or fling it down faster than this (pt/s) for a shorter drag. */
const DISMISS_VELOCITY = 800;
const DRAG_SPRING = { damping: 24, stiffness: 320, mass: 0.7 };
/** How long a dragged-down sheet waits for its caller to close it before it comes back up. */
const DRAG_CLOSE_WAIT_MS = 150;

/** "Discard your changes?", drawn over the sheet. Made by `useDiscardGuard`, not by hand. */
export type SheetDiscardPrompt = DiscardCopy & {
  visible: boolean;
  onKeep: () => void;
  onDiscard: () => void;
};

type SheetProps = {
  visible: boolean;
  onClose: () => void;
  /** Cap the sheet height (default 90%). */
  maxHeight?: DimensionValue;
  /**
   * Tall mode: pin the sheet to a fixed `maxHeight` and let the content fill it
   * (the child manages its own scrolling + horizontal padding). Use for screens
   * that need to show a long, scrollable body — e.g. the full booking detail.
   */
  fill?: boolean;
  /**
   * How the sheet yields to the soft keyboard:
   * - `'reserve'` (default): pad the body up by the keyboard height so nothing
   *   sits behind it. Right for short forms whose fields would otherwise hide.
   * - `'overlay'`: let the keyboard overlay the body and DON'T reserve space —
   *   the child is responsible for scrolling its focused field above the
   *   keyboard (e.g. `useSheetKeyboardScroll`). Use this for a tall scrollable
   *   body where reserving a keyboard-height block would otherwise show as a
   *   white band above the keyboard (the Modal window may also resize on Android,
   *   which double-counts the reserved space). See sheet-keyboard-avoidance memo.
   */
  keyboardAvoidance?: 'reserve' | 'overlay';
  /**
   * Client mode (POS, 2026-10-11): while a client holds the phone to tip and pay, the sheet fills
   * the screen in client navy with no handle, scrim tap or drag, and Back asks the staff stop panel
   * (`requestClientBack`) instead of closing. A client can then never close the payment by
   * accident. The content draws its own safe areas.
   */
  takeover?: boolean;
  /**
   * The unsaved-changes question (`useDiscardGuard(...).sheetProps`). It is drawn inside this
   * sheet's own window: a second Modal over an open one is silently dropped on iOS.
   */
  discardPrompt?: SheetDiscardPrompt;
  children: ReactNode;
};

/**
 * Bottom sheet — the one Modal-based sheet used across the app. Theme-aware
 * scrim, drag handle, bottom safe area and keyboard avoidance; callers supply
 * the content (header, scroll body, actions).
 */
export function Sheet({
  visible,
  onClose,
  maxHeight = '90%',
  fill = false,
  keyboardAvoidance = 'reserve',
  takeover = false,
  discardPrompt,
  children,
}: SheetProps) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  // A sheet is one task, not a whole screen: on a tablet it stops at a card in
  // the middle instead of running the full width of the window with its title at
  // one edge and its buttons at the other. Undefined on a phone, where the cap
  // never bites.
  const sheetMaxWidth = useContentMaxWidth(SHEET_MAX_WIDTH);
  // Counted while open, so an in-app prompt knows it cannot appear over this window.
  useOverlayOpen(visible);
  const asking = Boolean(discardPrompt?.visible) && !takeover;

  // How the sheet yields to the keyboard. A `fill` sheet keeps its fixed height and shrinks its
  // body (SheetContent). A content-sized sheet lifts whole: padding it instead counted the keyboard
  // against its `maxHeight`, so a form taller than what was left ran out of the bottom, buttons
  // first. Its cap becomes the room above the keyboard, so a body that can shrink still does.
  const rootInsets = useSafeAreaInsets();
  // The Modal's own measured height: `useWindowDimensions` read about 300 points short of it on a
  // Samsung with the keyboard up, which squeezed the sheet and clipped its buttons.
  const frameHeight = useSharedValue(0);
  const keyboardInset = useKeyboardInset(rootInsets.bottom);
  const liftsWhole = !fill && !takeover && keyboardAvoidance === 'reserve';
  const topLimit = Math.max(StatusBar.currentHeight ?? 0, rootInsets.top);
  const sheetLift = useAnimatedStyle(() => {
    if (!liftsWhole) return {};
    const inset = keyboardInset.value;
    if (inset <= 0) return { marginBottom: 0, maxHeight };
    return {
      marginBottom: inset,
      maxHeight: frameHeight.value > 0 ? frameHeight.value - topLimit - inset : maxHeight,
    };
  });

  // Drag-to-dismiss: a downward pan on the handle/header translates the whole
  // sheet down; releasing past a distance/velocity threshold closes it,
  // otherwise it springs back. The translate never fights the keyboard's margin
  // or padding, being a transform. The gesture is scoped to the handle region
  // only, so scroll bodies in `fill` sheets keep working untouched.
  const dragY = useSharedValue(0);

  // Reset the drag offset whenever the sheet (re)opens, so a sheet dismissed by
  // dragging doesn't reappear mid-slide on its next open.
  useEffect(() => {
    if (visible) dragY.set(0);
  }, [visible, dragY]);

  // A drag that did not close the sheet (it asked about unsaved changes, or its caller was busy
  // saving) leaves it pulled down, so it comes back up. When it is closing it slides on from there.
  const [dragsToClose, setDragsToClose] = useState(0);
  useEffect(() => {
    if (!visible || dragsToClose === 0) return;
    const timer = setTimeout(() => {
      dragY.set(reduceMotion ? 0 : withSpring(0, DRAG_SPRING));
    }, DRAG_CLOSE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [visible, dragsToClose, dragY, reduceMotion]);

  // Android hands Back to the Modal even while the keyboard is up, so one press used to hide the
  // keyboard AND close the sheet, throwing away what was typed (found on a Samsung, 2026-10-11).
  // With the keyboard up, Back only puts the keyboard away; the next Back closes the sheet.
  const handleRequestClose = () => {
    if (Keyboard.isVisible()) {
      Keyboard.dismiss();
      return;
    }
    // In client mode Back belongs to staff's "Stop this card payment?" panel, never to closing.
    if (takeover) {
      requestClientBack();
      return;
    }
    // Back on the question itself goes back to the form, never past it.
    if (asking) {
      discardPrompt?.onKeep();
      return;
    }
    onClose();
  };

  const settleBack = () => {
    'worklet';
    dragY.set(reduceMotion ? 0 : withSpring(0, DRAG_SPRING));
  };

  const closeFromDrag = () => {
    onClose();
    setDragsToClose((n) => n + 1);
  };

  const panGesture = Gesture.Pan()
    // Only engage on a deliberate downward drag — a tap still fires the
    // Pressable's onPress (close), and horizontal movement is ignored.
    .activeOffsetY(10)
    .failOffsetY(-10)
    .onChange((event) => {
      // Only track downward drift; ignore upward pulls so the sheet can't lift
      // off its resting edge.
      dragY.set(Math.max(0, dragY.get() + event.changeY));
    })
    .onEnd((event) => {
      if (event.translationY > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY) {
        runOnJS(closeFromDrag)();
      } else {
        settleBack();
      }
    });

  const sheetTransform = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.get() }],
  }));

  // Client mode fades in over 300 ms. It is the same view as the sheet, restyled, so the opacity is
  // animated here rather than with an `entering` animation, which would need a new view.
  const takeoverOpacity = useSharedValue(1);
  useEffect(() => {
    if (!takeover || reduceMotion) return;
    takeoverOpacity.set(0);
    takeoverOpacity.set(withTiming(1, { duration: 300 }));
  }, [takeover, reduceMotion, takeoverOpacity]);
  const takeoverFade = useAnimatedStyle(() => ({ opacity: takeoverOpacity.get() }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduceMotion ? 'fade' : 'slide'}
      // A Modal runs in its OWN native window, which is not laid out edge-to-edge
      // unless told so. Without both flags the Android system navigation bar
      // flips from transparent to opaque the moment any sheet opens, and the
      // scrim stops short of it. RN warns if only one is set.
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={handleRequestClose}>
      {/* A Modal is a separate native window, and on Android the app's root
          GestureHandlerRootView (app/_layout.tsx) never sees its touches: every
          gesture-handler gesture in a sheet (this drag handle, the signature pad,
          photo framing, the cover cropper) silently did nothing there until the
          sheet brought a root of its own. Harmless on iOS and web. */}
      <GestureHandlerRootView
        style={[styles.root, { backgroundColor: colors.overlay }]}
        onLayout={(event) => frameHeight.set(event.nativeEvent.layout.height)}>
        <ModalWindowInsets>
          {takeover ? null : (
            <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss" />
          )}
          {/* The sheet and client mode are ONE view with ONE content column, only restyled, so the
              caller's content stays mounted when client mode starts or ends. Two separate views
              remounted it: a card payment waiting on the client's tip was thrown away the moment the
              phone was handed over, so with tips on no card payment could start (2026-10-12). */}
          <Animated.View
            // While the question is up, a screen reader stays on it.
            accessibilityElementsHidden={asking}
            importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}
            style={[
              ...(takeover
                ? [styles.takeover, { backgroundColor: clientColors.bg }]
                : [
                    styles.sheet,
                    { backgroundColor: colors.surfaceRaised },
                    sheetMaxWidth ? { maxWidth: sheetMaxWidth } : null,
                    fill ? { height: maxHeight } : { maxHeight },
                  ]),
              sheetLift,
              sheetTransform,
              takeoverFade,
            ]}>
            <SheetContent fill={fill} keyboardAvoidance={keyboardAvoidance} keyboardInset={keyboardInset} takeover={takeover}>
              {takeover ? null : (
                <GestureDetector gesture={panGesture}>
                  <Pressable
                    onPress={onClose}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    accessibilityHint="Or drag down to dismiss"
                    hitSlop={12}
                    style={styles.handleHitArea}>
                    <View style={[styles.handle, { backgroundColor: colors.border }]} />
                  </Pressable>
                </GestureDetector>
              )}
              {children}
            </SheetContent>
          </Animated.View>
          {asking && discardPrompt ? (
            <View style={styles.question} accessibilityViewIsModal>
              <Pressable
                style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
                onPress={discardPrompt.onKeep}
                accessible={false}
                testID="discard-scrim"
              />
              <QuestionCard maxWidth={sheetMaxWidth} backgroundColor={colors.surfaceRaised}>
                <DiscardQuestion {...discardPrompt} />
              </QuestionCard>
            </View>
          ) : null}
          {/* Toasts raised while the sheet is open, drawn in its own window (the root host is behind it). */}
          <SheetToastHost />
        </ModalWindowInsets>
        {/* The app-lock cover must be rendered INSIDE this Modal: the provider's
            own cover lives in the root view, and a Modal is a separate native
            window that no zIndex can reach over. Without this, backgrounding the
            app with a sheet open leaves client PII in the app-switcher snapshot
            and visible behind a cancelled biometric prompt. */}
        <AppLockCover />
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * Where the sheet reads its bottom safe area from.
 *
 * Android: the Modal's OWN window. `navigationBarTranslucent` makes that window
 * edge-to-edge on every Android version, so the sheet always draws behind the
 * navigation bar. The activity, though, is edge-to-edge only where the OS
 * enforces it (Android 15+) or the host opts in. Where it is not, the root
 * provider sits above the nav bar and reads a bottom inset of 0, which is how a
 * `fill` sheet's footer came to sit half under a three-button nav bar on an
 * Android 12 tablet in Expo Go (27 Sep 2026). A provider inside the Modal
 * measures the window the sheet is actually drawn in; it starts from the root's
 * metrics and corrects itself once the window has been measured.
 *
 * iOS and web: the root metrics, unchanged. A native safe-area view inside a
 * Modal within a Modal (booking detail → Modify) measures nothing on iOS,
 * dropping the pinned action row onto the home indicator, while the root
 * provider's metrics hold however deeply the Modal is nested.
 */
function ModalWindowInsets({ children }: { children: ReactNode }) {
  if (Platform.OS === 'android') {
    return <SafeAreaProvider style={styles.frame}>{children}</SafeAreaProvider>;
  }
  return <View style={styles.frame}>{children}</View>;
}

/**
 * The padded column the handle and the caller's content sit in: the bottom
 * safe area, plus the keyboard lift in a `fill` sheet. A component of its own
 * so the insets are read from inside `ModalWindowInsets`.
 */
function SheetContent({
  fill,
  keyboardAvoidance,
  keyboardInset,
  takeover,
  children,
}: {
  fill: boolean;
  keyboardAvoidance: 'reserve' | 'overlay';
  keyboardInset: SharedValue<number>;
  /** Client mode: the content fills the screen and draws its own safe areas, so no padding here. */
  takeover: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();

  // Lift the content above the keyboard. `fill` sheets keep their fixed height
  // and shrink the body from the bottom (no top clipping). Content-sized sheets
  // lift whole instead (see `sheetLift`), so they take nothing here.
  //
  // `overlay` mode reserves NO keyboard space — the keyboard simply overlays the
  // body and the child scrolls its focused field above it. This avoids the
  // white band that reserving would otherwise leave above the keyboard.
  //
  // The bottom safe area is padding here rather than a native <SafeAreaView>
  // (see `ModalWindowInsets` for where the value comes from).
  //
  // `fill` sheets also need a margin of their own. The flag used to give them 0
  // — it existed only to keep the pre-keyboard resting layout byte-identical —
  // which left their pinned footer sitting hard on the safe-area boundary.
  // Content-sized sheets are unchanged: lg + inset, exactly as before.
  const basePad = takeover ? 0 : (fill ? spacing.md : spacing.lg) + insets.bottom;
  const animatedPad = useAnimatedStyle(() => ({
    paddingBottom: basePad + (fill && !takeover && keyboardAvoidance === 'reserve' ? keyboardInset.value : 0),
  }));

  return (
    <Animated.View style={[takeover ? styles.contentTakeover : fill ? styles.contentFill : styles.content, animatedPad]}>
      {children}
    </Animated.View>
  );
}

/** The question's card. A component of its own so its bottom inset is the Modal window's. */
function QuestionCard({
  maxWidth,
  backgroundColor,
  children,
}: {
  maxWidth: number | undefined;
  backgroundColor: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.sheet,
        styles.questionCard,
        { backgroundColor, paddingBottom: spacing.lg + insets.bottom },
        maxWidth ? { maxWidth } : null,
      ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  frame: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    alignSelf: 'center',
    borderTopLeftRadius: radius.surface,
    borderTopRightRadius: radius.surface,
  },
  question: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'flex-end',
  },
  questionCard: {
    padding: spacing.lg,
  },
  takeover: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  content: {
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  contentFill: {
    flex: 1,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  contentTakeover: {
    flex: 1,
  },
  handleHitArea: {
    alignSelf: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xl,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
  },
});
