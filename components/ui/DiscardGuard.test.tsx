/**
 * The unsaved-changes guard (UX audit RE-9, AS-2, AS-3): every way out of a sheet or a screen asks
 * first while there is something to lose, and only then.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { Keyboard, Pressable, Text } from 'react-native';

import { useDiscardGuard, useLeaveGuard } from './DiscardGuard';
import { Sheet } from './Sheet';

// The real hook, in the real expo-router stack (jest.setup.js has a stand-in for other suites).
jest.mock('@/lib/navigation/usePreventLeave', () => jest.requireActual('@/lib/navigation/usePreventLeave'));
jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/providers/AppLockProvider', () => ({ AppLockCover: () => null }));

let mockEndDrag: ((e: { translationY: number; velocityY: number }) => void) | null = null;
jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { View } = require('react-native');
  const builder: Record<string, (fn: never) => unknown> = {};
  for (const m of ['activeOffsetY', 'failOffsetY', 'onChange']) builder[m] = () => builder;
  builder.onEnd = (fn) => {
    mockEndDrag = fn;
    return builder;
  };
  return {
    Gesture: { Pan: () => builder },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    GestureHandlerRootView: (props: object) => React.createElement(View, props),
  };
});

type Node = { parent: Node | null; props: { onRequestClose?: () => void } };
function androidBack() {
  let node = screen.getByText('Form') as unknown as Node | null;
  while (node && typeof node.props?.onRequestClose !== 'function') node = node.parent;
  if (!node) throw new Error('No Modal host above the sheet');
  node.props.onRequestClose?.();
}

function FormSheet({ dirty, busy, onClose }: { dirty: boolean; busy?: boolean; onClose: () => void }) {
  const guard = useDiscardGuard({ dirty, busy, onClose });
  return (
    <Sheet visible {...guard.sheetProps}>
      <Text>Form</Text>
      <Pressable onPress={guard.requestClose}>
        <Text>X</Text>
      </Pressable>
    </Sheet>
  );
}

const waysOut: [string, () => void][] = [
  ['the X', () => fireEvent.press(screen.getByText('X'))],
  ['a tap on the dimmed area', () => fireEvent.press(screen.getByLabelText('Dismiss'))],
  ['a tap on the handle', () => fireEvent.press(screen.getByLabelText('Close'))],
  ['a drag down', () => mockEndDrag?.({ translationY: 200, velocityY: 0 })],
  ['Android Back', androidBack],
];

beforeEach(() => jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false));
afterEach(() => jest.restoreAllMocks());

describe('a sheet with unsaved changes', () => {
  it.each(waysOut)('asks before %s closes it, and keeps the form on "Keep editing"', async (_name, leave) => {
    const onClose = jest.fn();
    await render(<FormSheet dirty onClose={onClose} />);
    await act(async () => leave());
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(await screen.findByText('Keep editing'));
    expect(screen.queryByText('Discard changes')).toBeNull();
    expect(screen.getByText('Form')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(waysOut)('closes at once by %s when nothing changed', async (_name, leave) => {
    const onClose = jest.fn();
    await render(<FormSheet dirty={false} onClose={onClose} />);
    await act(async () => leave());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Keep editing')).toBeNull();
  });

  it('closes once "Discard changes" is chosen', async () => {
    const onClose = jest.fn();
    await render(<FormSheet dirty onClose={onClose} />);
    await fireEvent.press(screen.getByText('X'));
    await fireEvent.press(screen.getByText('Discard changes'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Keep editing')).toBeNull();
  });

  it('goes back to the form on Android Back over the question', async () => {
    const onClose = jest.fn();
    await render(<FormSheet dirty onClose={onClose} />);
    await fireEvent.press(screen.getByText('X'));
    await act(async () => {
      // The form is hidden from a screen reader while the question is up, so read past that.
      let node = screen.getByText('Discard changes') as unknown as Node | null;
      while (node && typeof node.props?.onRequestClose !== 'function') node = node.parent;
      node?.props.onRequestClose?.();
    });
    expect(screen.queryByText('Discard changes')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('forgets the question when the form is saved under it, so the next edit does not raise it', async () => {
    const onClose = jest.fn();
    const { rerender } = await render(<FormSheet dirty onClose={onClose} />);
    await fireEvent.press(screen.getByText('X'));
    expect(screen.getByText('Discard changes')).toBeTruthy();
    await rerender(<FormSheet dirty={false} onClose={onClose} />);
    await rerender(<FormSheet dirty onClose={onClose} />);
    expect(screen.queryByText('Discard changes')).toBeNull();
  });

  it('does not close while a save is running', async () => {
    const onClose = jest.fn();
    await render(<FormSheet dirty busy onClose={onClose} />);
    await fireEvent.press(screen.getByText('X'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText('Discard changes')).toBeNull();
  });
});

describe('a screen with unsaved changes', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Stack, router } = require('expo-router') as typeof import('expo-router');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { renderRouter } = require('expo-router/testing-library') as typeof import('expo-router/testing-library');

  let guard: ReturnType<typeof useLeaveGuard>;
  let dirty = true;
  let setSaved: (saved: boolean) => void;
  function Settings() {
    const [saved, set] = useState(false);
    const g = useLeaveGuard({ dirty: dirty && !saved });
    useEffect(() => {
      setSaved = set;
    }, []);
    useEffect(() => {
      guard = g;
    });
    return (
      <>
        <Text>Settings form</Text>
        {g.dialog}
      </>
    );
  }

  async function open() {
    await renderRouter(
      { _layout: () => <Stack />, index: () => <Text>More</Text>, settings: Settings },
      { initialUrl: '/' },
    );
    await act(async () => router.push('/settings' as never));
    expect(screen.getByText('Settings form')).toBeTruthy();
  }

  it('asks, stays on "Keep editing", and leaves on "Discard changes"', async () => {
    dirty = true;
    await open();
    await act(async () => router.back());
    await fireEvent.press(await screen.findByText('Keep editing'));
    expect(screen.getByText('Settings form')).toBeTruthy();
    await act(async () => router.back());
    await fireEvent.press(await screen.findByText('Discard changes'));
    expect(screen.queryByText('Settings form')).toBeNull();
  });

  it('forgets the question when the work is saved under it, so the next edit does not raise it', async () => {
    dirty = true;
    await open();
    await act(async () => router.back());
    await screen.findByText('Discard changes');
    await act(async () => setSaved(true));
    await act(async () => setSaved(false));
    expect(screen.queryByText('Discard changes')).toBeNull();
    expect(screen.getByText('Settings form')).toBeTruthy();
  });

  it('leaves at once when nothing changed', async () => {
    dirty = false;
    await open();
    await act(async () => router.back());
    expect(screen.queryByText('Settings form')).toBeNull();
  });

  it('leaves without asking through `leave`, for a save that has just gone through', async () => {
    dirty = true;
    await open();
    await act(async () => guard.leave(() => router.back()));
    expect(screen.queryByText('Discard changes')).toBeNull();
    expect(screen.queryByText('Settings form')).toBeNull();
  });
});
