/**
 * What next after an import (web parity, 13 Dec 2026): a member of a live collective has no booking
 * page of its own to set up, so it is sent to check how it appears on the shared page instead.
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }) }));
jest.mock('@/lib/import/api', () => {
  const actual = jest.requireActual('@/lib/import/api');
  const api = { remindersOff: async () => ({ upcoming_off: 0 }), turnOnReminders: async () => ({ turned_on: 0 }) };
  return { ...actual, useImportApi: () => api };
});
let mockCollectivePage: { name: string; host_name: string } | null = null;
jest.mock('@/lib/queries/useSetupStatus', () => ({
  useSetupStatus: () => ({ data: { collective_page: mockCollectivePage } }),
}));

import { FinishedNextSteps } from '@/components/import/FinishedNextSteps';

it('sends a collective member to the shared page', async () => {
  mockCollectivePage = { name: 'Juniper Hair Studio', host_name: 'Juniper Hair Studio' };
  await render(<FinishedNextSteps sessionId="s1" undoUntil={null} />);
  // Its new services are not on the page until the host adds them, so that comes straight after them.
  fireEvent.press(await screen.findByText('3. Suggest your new services to Juniper Hair Studio'));
  expect(mockPush).toHaveBeenCalledWith('/collective-area');
  expect(screen.getByText('5. Check how you appear on the Juniper Hair Studio booking page')).toBeTruthy();
  expect(screen.queryByText(/Set up your ResNeo booking page/)).toBeNull();
});

it('keeps the usual step for a business with its own page', async () => {
  mockCollectivePage = null;
  await render(<FinishedNextSteps sessionId="s1" undoUntil={null} />);
  expect(await screen.findByText('4. Set up your ResNeo booking page')).toBeTruthy();
});
