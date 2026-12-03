/**
 * The Support screen (HF-7, HF-19; final check, 3 Dec 2026): the help centre opens in the in-app
 * browser, the phone placeholder is region-neutral, Urgent is offered, and after sending the
 * reference the web answers with is shown.
 *
 * jest hoists mock factories above imports, so closed-over variables are `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockOpenWeb = jest.fn();
const mockApiFetch = jest.fn();
jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('@/lib/web/useOpenWebDashboard', () => ({ useOpenWebDashboard: () => mockOpenWeb }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ error: jest.fn(), success: jest.fn(), info: jest.fn() }) }));
jest.mock('@/lib/assistant/handoff', () => ({ takeHandoff: () => null }));
jest.mock('@/lib/haptics', () => ({ hapticSuccess: jest.fn(), hapticSelect: jest.fn(), hapticTap: jest.fn() }));
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

import SupportScreen from '@/app/(app)/support';

async function renderScreen() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  await render(
    <QueryClientProvider client={client}>
      <SupportScreen />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockOpenWeb.mockReset();
  mockApiFetch.mockReset();
});

describe('Support', () => {
  it('opens the help centre in the in-app browser, and asks for a phone number without assuming a country', async () => {
    await renderScreen();
    await act(async () => {
      fireEvent.press(screen.getByText('Browse the help centre'));
    });
    expect(mockOpenWeb).toHaveBeenCalledWith('/help');
    expect(screen.getByPlaceholderText('Best number to call you on')).toBeTruthy();
    expect(screen.queryByPlaceholderText(/\+44/)).toBeNull();
  });

  it('sends an urgent message and shows its reference', async () => {
    mockApiFetch.mockResolvedValue({ ok: true, reference: 'RN-AB34-CD', acknowledged: true });
    await renderScreen();
    await act(async () => {
      fireEvent.press(screen.getByText('Urgent'));
    });
    expect(screen.getByText(/clients cannot book or pay/)).toBeTruthy();
    await act(async () => {
      fireEvent.changeText(screen.getByPlaceholderText('Brief summary of your question'), 'Clients cannot pay');
      fireEvent.changeText(screen.getByPlaceholderText(/Describe your issue/), 'The card step fails.');
    });
    await act(async () => {
      fireEvent.press(screen.getByText('Send message'));
    });
    const body = JSON.parse(mockApiFetch.mock.calls[0][1].body as string);
    expect(body.category).toBe('urgent');
    expect(await screen.findByText('Your reference is RN-AB34-CD.')).toBeTruthy();
    expect(screen.getByText('We have emailed this reference to you too. We usually reply within 24 hours.')).toBeTruthy();
    expect(screen.getByText('You marked this as urgent, so it reaches our team flagged as urgent.')).toBeTruthy();
  });
});
