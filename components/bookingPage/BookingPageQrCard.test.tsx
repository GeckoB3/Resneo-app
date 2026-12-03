/**
 * Render + interaction test for the booking-page QR card (audit 12, Medium).
 *
 * `react-native-qrcode-svg` renders through `react-native-svg`; we mock it so the
 * test doesn't drive the SVG renderer, and so we can feed a deterministic
 * `getRef().toDataURL(cb)` (the real capture API) into the Share handler. The
 * native share path (`expo-file-system/legacy` + `expo-sharing`) is mocked too —
 * the on-device behaviour itself still needs a real-device smoke test.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

// --- QR component: capture the value + hand the share handler a fake SVG ref. -
const mockToDataURL = jest.fn((cb: (data: string) => void) => cb('BASE64PNGDATA'));
jest.mock('react-native-qrcode-svg', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ value, getRef }: { value: string; getRef?: (c: unknown) => void }) => {
      // Mirror the real component handing back an SVG ref with toDataURL.
      if (getRef) getRef({ toDataURL: mockToDataURL });
      return React.createElement(Text, { testID: 'qr-mock' }, value);
    },
  };
});

// --- Native share stack (dynamic require()d inside the component). -----------
const mockWriteAsStringAsync = jest.fn((..._a: unknown[]) => Promise.resolve());
const mockShareAsync = jest.fn((..._a: unknown[]) => Promise.resolve());
const mockIsAvailableAsync = jest.fn((..._a: unknown[]) => Promise.resolve(true));
jest.mock(
  'expo-file-system/legacy',
  () => ({
    cacheDirectory: 'file:///cache/',
    writeAsStringAsync: (...args: unknown[]) => mockWriteAsStringAsync(...args),
    EncodingType: { Base64: 'base64' },
  }),
);
jest.mock(
  'expo-sharing',
  () => ({
    isAvailableAsync: () => mockIsAvailableAsync(),
    shareAsync: (...args: unknown[]) => mockShareAsync(...args),
  }),
);

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

// Sharing the code counts as sharing the booking link (web PL-1, as the web's QR download does).
const mockReport = jest.fn();
jest.mock('@/lib/metrics/reportActivationEvent', () => ({
  reportActivationEvent: (...args: unknown[]) => mockReport(...args),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-1' }));

import { BookingPageQrCard } from '@/components/bookingPage/BookingPageQrCard';

async function press(getEl: () => Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(getEl());
  });
}

beforeEach(() => {
  mockReport.mockClear();
  mockToDataURL.mockClear();
  mockWriteAsStringAsync.mockClear();
  mockShareAsync.mockClear();
  mockIsAvailableAsync.mockClear();
  mockToast.success.mockClear();
  mockToast.error.mockClear();
  mockToast.info.mockClear();
});

describe('BookingPageQrCard', () => {
  it('renders the QR for the booking URL plus the venue name and a share action', async () => {
    await render(
      <BookingPageQrCard
        url="https://app.example.com/book/plus-1"
        label="Plus One Salon"
        slug="plus-1"
      />,
    );

    // The (mocked) QR encodes the public booking URL.
    expect(screen.getByTestId('qr-mock').props.children).toBe('https://app.example.com/book/plus-1');
    expect(screen.getByText('Plus One Salon')).toBeTruthy();
    expect(screen.getByText('Share QR code')).toBeTruthy();
  });

  it('captures the SVG to a PNG and opens the native share sheet on Share', async () => {
    await render(
      <BookingPageQrCard
        url="https://app.example.com/book/plus-1"
        label="Plus One Salon"
        slug="plus-1"
      />,
    );

    await press(() => screen.getByText('Share QR code'));

    // Captured the rendered SVG → base64 PNG…
    expect(mockToDataURL).toHaveBeenCalledTimes(1);
    // …wrote it to a cache file as base64…
    expect(mockWriteAsStringAsync).toHaveBeenCalledTimes(1);
    const [uri, data, opts] = mockWriteAsStringAsync.mock.calls[0] as [
      string,
      string,
      { encoding?: string },
    ];
    expect(uri).toBe('file:///cache/booking-qr-plus-1.png');
    expect(data).toBe('BASE64PNGDATA');
    expect(opts.encoding).toBe('base64');
    // …and handed the PNG to the OS share sheet.
    expect(mockShareAsync).toHaveBeenCalledTimes(1);
    const [shareUri, shareOpts] = mockShareAsync.mock.calls[0] as [string, Record<string, unknown>];
    expect(shareUri).toBe('file:///cache/booking-qr-plus-1.png');
    expect(shareOpts.mimeType).toBe('image/png');
    expect(shareOpts.dialogTitle).toBe('Booking QR code for Plus One Salon');
  });

  it('names a combined page’s code after the collective, and says where it opens', async () => {
    await render(
      <BookingPageQrCard
        url="https://app.example.com/book/c/hair-collective"
        label="The Hair Collective"
        slug="hair-collective"
        combined
      />,
    );

    expect(screen.getByTestId('qr-mock').props.children).toBe('https://app.example.com/book/c/hair-collective');
    expect(screen.getByText('The Hair Collective')).toBeTruthy();
    expect(screen.getByText(/the combined booking page/)).toBeTruthy();

    await press(() => screen.getByText('Share QR code'));
    expect(mockWriteAsStringAsync.mock.calls[0]?.[0]).toBe('file:///cache/booking-qr-hair-collective.png');
  });

  it('reports booking_link_shared once the share sheet has opened', async () => {
    await render(<BookingPageQrCard url="https://app.example.com/book/plus-1" label="Plus One Salon" slug="plus-1" />);
    await press(() => screen.getByText('Share QR code'));
    expect(mockReport).toHaveBeenCalledTimes(1);
    expect(mockReport).toHaveBeenCalledWith('token-1', 'booking_link_shared');
  });

  it('reports nothing when the code could not be shared', async () => {
    mockIsAvailableAsync.mockResolvedValueOnce(false);
    await render(<BookingPageQrCard url="https://app.example.com/book/plus-1" label="Plus One Salon" slug="plus-1" />);
    await press(() => screen.getByText('Share QR code'));
    expect(mockToast.error).toHaveBeenCalledWith('Sharing is not available on this device.');
    expect(mockReport).not.toHaveBeenCalled();

    mockShareAsync.mockRejectedValueOnce(new Error('cancelled'));
    await press(() => screen.getByText('Share QR code'));
    expect(mockReport).not.toHaveBeenCalled();
  });
});
