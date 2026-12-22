/** One set-up card at a time on Today (UX audit AS-1). */
import { render, screen } from '@testing-library/react-native';

jest.mock('@/components/today/GoLiveCard', () => {
  const { Text } = require('react-native');
  return { GoLiveCard: () => <Text>go live card</Text> };
});
jest.mock('@/components/today/SetupChecklistCard', () => {
  const { Text } = require('react-native');
  return { SetupChecklistCard: () => <Text>checklist</Text> };
});
jest.mock('@/lib/queries/useStaffMe', () => ({ useStaffMe: () => ({ data: { staff: { role: 'admin' } } }) }));
let mockStatus: { is_admin: boolean; onboarding_completed: boolean } | undefined;
jest.mock('@/lib/queries/useSetupStatus', () => ({ useSetupStatus: () => ({ data: mockStatus }) }));

import { SetupCards } from './SetupCards';

it('leaves the checklist out until the business is live', async () => {
  mockStatus = { is_admin: true, onboarding_completed: false };
  await render(<SetupCards />);
  expect(screen.getByText('go live card')).toBeTruthy();
  expect(screen.queryByText('checklist')).toBeNull();
});

it('shows the checklist once it is', async () => {
  mockStatus = { is_admin: true, onboarding_completed: true };
  await render(<SetupCards />);
  expect(screen.getByText('checklist')).toBeTruthy();
});
