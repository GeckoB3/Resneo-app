/**
 * AP-6 (first-run part): admins of a business still setting up open on Today, once per launch;
 * everyone else, and every finished business, stays on Calendar.
 */
import { renderHook } from '@testing-library/react-native';

const mockPush = jest.fn();
let mockPathname = '/';
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname,
}));

let mockRole = 'admin';
jest.mock('@/lib/queries/useStaffMe', () => ({ useStaffMe: () => ({ data: { staff: { role: mockRole } } }) }));

let mockStatus: { is_admin: boolean; onboarding_completed: boolean } | undefined;
jest.mock('@/lib/queries/useSetupStatus', () => ({ useSetupStatus: () => ({ data: mockStatus }) }));

let mockVenueId = 'venue-1';
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: { id: mockVenueId } }) }));

import {
  __resetOpenTodayForTests,
  shouldOpenToday,
  useOpenTodayUntilSetUp,
} from '@/lib/navigation/useOpenTodayUntilSetUp';

beforeEach(() => {
  __resetOpenTodayForTests();
  mockPush.mockClear();
  mockPathname = '/';
  mockRole = 'admin';
  mockVenueId = 'venue-1';
  mockStatus = { is_admin: true, onboarding_completed: false };
});

describe('shouldOpenToday', () => {
  it('only for an admin of an unfinished business, and only from Calendar', () => {
    expect(shouldOpenToday({ is_admin: true, onboarding_completed: false }, '/')).toBe(true);
    expect(shouldOpenToday({ is_admin: true, onboarding_completed: true }, '/')).toBe(false);
    expect(shouldOpenToday({ is_admin: false, onboarding_completed: false }, '/')).toBe(false);
    expect(shouldOpenToday({ is_admin: true, onboarding_completed: false }, '/booking/abc')).toBe(false);
    expect(shouldOpenToday(undefined, '/')).toBe(false);
  });
});

describe('useOpenTodayUntilSetUp', () => {
  it('opens Today for an admin still setting up', async () => {
    await renderHook(() => useOpenTodayUntilSetUp());
    expect(mockPush).toHaveBeenCalledWith('/today');
  });

  it('does it once per launch, so going back to Calendar stays there', async () => {
    const first = await renderHook(() => useOpenTodayUntilSetUp());
    await first.unmount();
    await renderHook(() => useOpenTodayUntilSetUp());
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('keeps Calendar once set-up is finished', async () => {
    mockStatus = { is_admin: true, onboarding_completed: true };
    await renderHook(() => useOpenTodayUntilSetUp());
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('keeps Calendar for team members', async () => {
    mockRole = 'staff';
    mockStatus = { is_admin: false, onboarding_completed: false };
    await renderHook(() => useOpenTodayUntilSetUp());
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('waits for the setup status before deciding', async () => {
    mockStatus = undefined;
    const hook = await renderHook(() => useOpenTodayUntilSetUp());
    expect(mockPush).not.toHaveBeenCalled();
    mockStatus = { is_admin: true, onboarding_completed: false };
    await hook.rerender({});
    expect(mockPush).toHaveBeenCalledWith('/today');
  });
});
