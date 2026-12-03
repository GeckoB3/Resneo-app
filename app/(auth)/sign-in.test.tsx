/**
 * Sign-in copy (AP-5, owner decision 2, review 2 Dec 2026): a line for new businesses pointing to
 * resneo.com (a link on Android only, App Store rule 3.1.1), a "Nothing arriving?" line that is
 * true for owners and clients both, and no "Magic Link" jargon: the app's email is used for its
 * code, so the tab and button say "code".
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockOpenBrowser = jest.fn((..._a: unknown[]) => Promise.resolve());
jest.mock('expo-web-browser', () => ({
  openBrowserAsync: (...args: unknown[]) => mockOpenBrowser(...args),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn(() => Promise.resolve('')) }));
jest.mock('@/lib/env', () => ({ isBackendConfigured: () => true }));
jest.mock('@/lib/analytics', () => ({
  ANALYTICS_EVENTS: { signInStarted: 'a', signInFailed: 'b', signInSucceeded: 'c' },
  track: jest.fn(),
}));

const mockSignInWithEmail = jest.fn((..._a: unknown[]) => Promise.resolve({ error: null, codeSent: true }));
jest.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    signInWithEmail: (...args: unknown[]) => mockSignInWithEmail(...args),
    verifySignInCode: jest.fn(),
    signInWithPassword: jest.fn(),
    initError: null,
  }),
}));

import { NewBusinessLine, NEW_BUSINESS_SIGNUP_URL } from '@/components/auth/NewBusinessLine';
import { NOTHING_ARRIVING } from '@/components/auth/sign-in-copy';
import SignInScreen from '@/app/(auth)/sign-in';

beforeEach(() => {
  mockOpenBrowser.mockClear();
  mockSignInWithEmail.mockClear();
});

describe('the new-business line', () => {
  it('is on the sign-in screen', async () => {
    await render(<SignInScreen />);
    expect(screen.getByText(/New to ResNeo\? Start your free trial at/)).toBeTruthy();
  });

  it('is plain text on iPhone, with no link', async () => {
    await render(<NewBusinessLine platform="ios" />);
    expect(screen.getByText('New to ResNeo? Start your free trial at resneo.com.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('links resneo.com to the plan chooser on Android, in the in-app browser', async () => {
    await render(<NewBusinessLine platform="android" />);
    const link = screen.getByRole('link');
    await act(async () => {
      fireEvent.press(link);
    });
    expect(mockOpenBrowser).toHaveBeenCalledWith(NEW_BUSINESS_SIGNUP_URL);
    expect(NEW_BUSINESS_SIGNUP_URL).toBe('https://www.resneo.com/signup/choose-plan');
  });
});

describe('no "Magic Link" jargon', () => {
  it('names the tab and the button for the code the email holds', async () => {
    await render(<SignInScreen />);
    expect(screen.queryByText(/magic link/i)).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByText('Email me a code'));
    });
    expect(screen.getByText('Email me a sign-in code')).toBeTruthy();
    expect(screen.queryByText(/magic link/i)).toBeNull();
  });
});

describe('"Nothing arriving?"', () => {
  it('covers business owners, team members and clients, not only clients', () => {
    expect(NOTHING_ARRIVING).toMatch(/signs up at resneo\.com/);
    expect(NOTHING_ARRIVING).toMatch(/invited to a team/);
    expect(NOTHING_ARRIVING).toMatch(/first time they book/);
    // The old line said every account is made by booking, which is wrong for a business.
    expect(NOTHING_ARRIVING).not.toMatch(/Your ResNeo account is created the first time you book/);
    expect(NOTHING_ARRIVING).not.toContain('\u2014');
  });

  it('shows after a code is sent', async () => {
    await render(<SignInScreen />);
    await act(async () => {
      fireEvent.press(screen.getByText('Email me a code'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByPlaceholderText('you@email.com'), 'owner@example.com');
    });
    await act(async () => {
      fireEvent.press(screen.getByText('Email me a sign-in code'));
    });
    expect(mockSignInWithEmail).toHaveBeenCalledWith('owner@example.com');
    expect(screen.getByText(NOTHING_ARRIVING)).toBeTruthy();
  });
});
