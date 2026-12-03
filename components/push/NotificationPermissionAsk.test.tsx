/**
 * "Get new bookings and cancellations as they happen" (AP-11): the reason before the OS question,
 * shown once the app has settled, only while the question is open, and never at the same moment
 * as the Tap to Pay introduction or the site picker.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/components/ui/Sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});
let mockPath = '/';
jest.mock('expo-router', () => ({ usePathname: () => mockPath }));
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
jest.mock('@/providers/AppLockProvider', () => ({ useAppLock: () => ({ isLocked: false }) }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'tok' }));
let mockSiteDue = false;
jest.mock('@/lib/sites/active-site', () => ({
  isSiteOfferDue: () => mockSiteDue,
  subscribeSiteOffer: () => () => undefined,
}));
let mockState = 'undetermined';
let mockSnoozed = false;
const mockSnooze = jest.fn();
jest.mock('@/lib/push/permission-ask', () => ({
  ...jest.requireActual('@/lib/push/permission-ask'),
  pushPermissionState: async () => mockState,
  pushAskSnoozed: async () => mockSnoozed,
  snoozePushAsk: (...a: unknown[]) => mockSnooze(...a),
}));
const mockRegister = jest.fn(async () => ({ registered: true }));
jest.mock('@/lib/push/registerDevice', () => ({ registerCurrentDeviceForPush: (...a: unknown[]) => mockRegister(...(a as [])) }));

import { NotificationPermissionAsk, PUSH_ASK_DELAY_MS } from '@/components/push/NotificationPermissionAsk';
import { __resetStartupPromptsForTests, claimStartupPrompt } from '@/lib/ui/startup-prompts';

const TITLE = 'Get new bookings and cancellations as they happen';

async function mountAndWait() {
  await render(<NotificationPermissionAsk ready />);
  await act(async () => {
    jest.advanceTimersByTime(PUSH_ASK_DELAY_MS);
  });
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  __resetStartupPromptsForTests();
  mockState = 'undetermined';
  mockSnoozed = false;
  mockSiteDue = false;
  mockPath = '/';
  mockRegister.mockClear();
  mockSnooze.mockClear();
});
afterEach(() => jest.useRealTimers());

it('explains first, then asks the OS from "Turn on notifications"', async () => {
  await mountAndWait();
  expect(screen.getByText(TITLE)).toBeTruthy();
  expect(mockRegister).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.press(screen.getByText('Turn on notifications'));
  });
  expect(mockRegister).toHaveBeenCalledWith({ accessToken: 'tok', audience: 'staff' });
  expect(screen.queryByText(TITLE)).toBeNull();
});

it('remembers "Not now" and asks nothing', async () => {
  await mountAndWait();
  await act(async () => {
    fireEvent.press(screen.getByText('Not now'));
  });
  expect(mockSnooze).toHaveBeenCalledWith('u1');
  expect(mockRegister).not.toHaveBeenCalled();
  expect(screen.queryByText(TITLE)).toBeNull();
});

it('shows nothing where permission is given, refused for good, or snoozed', async () => {
  for (const [state, snoozed] of [['granted', false], ['denied', false], ['undetermined', true]] as const) {
    mockState = state;
    mockSnoozed = snoozed;
    const view = await render(<NotificationPermissionAsk ready />);
    await act(async () => {
      jest.advanceTimersByTime(PUSH_ASK_DELAY_MS);
      await Promise.resolve();
    });
    expect(screen.queryByText(TITLE)).toBeNull();
    await act(async () => {
      await view.unmount();
    });
  }
});

it('waits while the Tap to Pay introduction holds the turn', async () => {
  claimStartupPrompt('tap-to-pay-intro');
  await mountAndWait();
  expect(screen.queryByText(TITLE)).toBeNull();
});

it('waits out the site picker', async () => {
  mockSiteDue = true;
  await mountAndWait();
  expect(screen.queryByText(TITLE)).toBeNull();
});
