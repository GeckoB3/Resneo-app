import { useNavigation } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';

/**
 * Stops the screen being closed while `prevent` is true, and hands `onBlocked` a function that
 * closes it after all (it runs the stopped action again: Back, a swipe, a replace).
 *
 * It is `usePreventRemove` and not a bare `beforeRemove` listener on purpose. A listener alone
 * hears about an iOS swipe back only once the screen has already gone, so it cannot stop it;
 * `usePreventRemove` also tells the native stack to refuse the swipe. It covers the header's back
 * button, Android Back, the swipe back and dragging a modal screen down.
 *
 * Screens use `useLeaveGuard` (components/ui/DiscardGuard), which adds the question.
 * jest.setup.js swaps this module for one that works without a navigator.
 */
export function usePreventLeave(prevent: boolean, onBlocked: (leave: () => void) => void): void {
  const navigation = useNavigation();
  usePreventRemove(prevent, ({ data }) =>
    // An action that was stopped once is not stopped a second time, so this goes through.
    onBlocked(() => navigation.dispatch(data.action as Parameters<typeof navigation.dispatch>[0])),
  );
}
