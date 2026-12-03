/**
 * Registration that waits to ask (AP-11): with `askPermission: false` the OS question is never
 * raised; a device whose permission is already given registers as before.
 */
const mockApiFetch = jest.fn();
jest.mock('@/lib/api/client', () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock('expo-device', () => ({ osVersion: '17.0', modelName: 'iPhone', isDevice: true }));
jest.mock('expo-notifications', () => ({}));
jest.mock('expo-constants', () => ({ expoConfig: { version: '1.0.8', extra: { eas: { projectId: 'proj-1' } } } }));
jest.mock('@/lib/push/runtime', () => ({ isExpoGoClient: () => false }));
const mockPermission = { status: 'undetermined', canAskAgain: true };
const mockRequest = jest.fn(async () => ({ status: 'granted' }));
jest.mock('@/lib/push/notificationsModule', () => ({
  Notifications: {
    getPermissionsAsync: async () => mockPermission,
    requestPermissionsAsync: () => mockRequest(),
    getExpoPushTokenAsync: async () => ({ data: 'ExponentPushToken[abc]' }),
  },
}));

import { __resetDeviceRegistrationForTests, registerCurrentDeviceForPush } from '@/lib/push/registerDevice';

beforeEach(() => {
  __resetDeviceRegistrationForTests();
  mockApiFetch.mockReset().mockResolvedValue({ device: { id: 'd1' } });
  mockRequest.mockClear();
  mockPermission.status = 'undetermined';
  mockPermission.canAskAgain = true;
});

it('leaves an unanswered question for the sheet, asking nothing', async () => {
  const result = await registerCurrentDeviceForPush({ accessToken: 't', audience: 'staff', askPermission: false });
  expect(result).toEqual({ registered: false, pushToken: null, reason: 'needs-ask' });
  expect(mockRequest).not.toHaveBeenCalled();
  expect(mockApiFetch).not.toHaveBeenCalled();
});

it('reads a refusal the OS will not ask again as denied', async () => {
  mockPermission.status = 'denied';
  mockPermission.canAskAgain = false;
  const result = await registerCurrentDeviceForPush({ accessToken: 't', audience: 'staff', askPermission: false });
  expect(result.reason).toBe('denied');
  expect(mockRequest).not.toHaveBeenCalled();
});

it('registers without asking where permission is already given', async () => {
  mockPermission.status = 'granted';
  const result = await registerCurrentDeviceForPush({ accessToken: 't', audience: 'staff', askPermission: false });
  expect(result.registered).toBe(true);
  expect(mockRequest).not.toHaveBeenCalled();
});

it('asks by default (the sheet\'s "Turn on notifications", and Settings)', async () => {
  const result = await registerCurrentDeviceForPush({ accessToken: 't', audience: 'staff' });
  expect(mockRequest).toHaveBeenCalledTimes(1);
  expect(result.registered).toBe(true);
});
