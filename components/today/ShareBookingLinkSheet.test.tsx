/**
 * Sharing the booking link (web FR-7): Copy link and Share report the PL-1 activation events, a
 * closed share sheet reports nothing, and a failure says what to do instead.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';

const mockSetString = jest.fn((..._a: unknown[]) => Promise.resolve(true));
jest.mock('expo-clipboard', () => ({ setStringAsync: (...a: unknown[]) => mockSetString(...a) }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-1' }));
const mockReport = jest.fn();
jest.mock('@/lib/metrics/reportActivationEvent', () => ({
  reportActivationEvent: (...a: unknown[]) => mockReport(...a),
}));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
jest.mock('@/components/bookingPage/BookingPageQrCard', () => ({ BookingPageQrCard: () => null }));
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), getWebUrl: () => '' }));

import { ShareBookingLinkSheet } from '@/components/today/ShareBookingLinkSheet';
import {
  bookingLinkShareText,
  publicBookingUrl,
  shareBookingLink,
  SHARE_FAILED_MESSAGE,
} from '@/lib/share/share-booking-link';

const URL = 'https://www.resneo.com/book/studio-one';
let shareSpy: jest.SpyInstance;

beforeEach(() => {
  mockReport.mockClear();
  mockSetString.mockClear();
  shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
});
afterEach(() => shareSpy.mockRestore());

async function renderSheet(onShared = jest.fn()) {
  await render(
    <ShareBookingLinkSheet visible onClose={jest.fn()} url={URL} slug="studio-one" businessName="Studio One" onShared={onShared} />,
  );
  return onShared;
}

async function press(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
}

it('builds the public address, never the dead app.resneo.com fallback', () => {
  expect(publicBookingUrl('studio one')).toBe('https://www.resneo.com/book/studio%20one');
  expect(bookingLinkShareText('Studio One')).toBe('Book with Studio One');
  expect(bookingLinkShareText(null)).toBe('Book online');
});

it('Copy link copies, reports booking_link_copied and counts as shared', async () => {
  const onShared = await renderSheet();
  await press('Copy link');
  expect(mockSetString).toHaveBeenCalledWith(URL);
  expect(mockReport).toHaveBeenCalledWith('token-1', 'booking_link_copied');
  expect(onShared).toHaveBeenCalled();
});

it('Share opens the share sheet and reports booking_link_shared', async () => {
  const onShared = await renderSheet();
  await press('Share');
  expect(shareSpy).toHaveBeenCalled();
  expect(mockReport).toHaveBeenCalledWith('token-1', 'booking_link_shared');
  expect(onShared).toHaveBeenCalled();
});

it('closing the share sheet reports nothing', async () => {
  shareSpy.mockResolvedValue({ action: Share.dismissedAction });
  const onShared = await renderSheet();
  await press('Share');
  expect(mockReport).not.toHaveBeenCalled();
  expect(onShared).not.toHaveBeenCalled();
});

it('says to copy instead when sharing cannot open', async () => {
  shareSpy.mockRejectedValue(new Error('nope'));
  await renderSheet();
  await press('Share');
  expect(screen.getByText(SHARE_FAILED_MESSAGE)).toBeTruthy();
});

it('puts the link in the message on Android, which has no link field', async () => {
  await shareBookingLink(URL, 'Studio One', 'android');
  expect(shareSpy).toHaveBeenCalledWith({ message: `Book with Studio One: ${URL}`, title: 'Studio One' });
  await shareBookingLink(URL, 'Studio One', 'ios');
  expect(shareSpy).toHaveBeenLastCalledWith({ message: 'Book with Studio One', url: URL }, { subject: 'Studio One' });
});
