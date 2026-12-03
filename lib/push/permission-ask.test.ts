const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
}));
jest.mock('@/lib/push/runtime', () => ({ isExpoGoClient: () => false }));
const mockPermission: { status: string; canAskAgain?: boolean } = { status: 'undetermined', canAskAgain: true };
jest.mock('@/lib/push/notificationsModule', () => ({
  Notifications: { getPermissionsAsync: async () => mockPermission },
}));

import {
  ASK_AGAIN_AFTER_MS,
  PUSH_ASK_COPY,
  pushAskSnoozed,
  pushPermissionState,
  snoozePushAsk,
} from '@/lib/push/permission-ask';

beforeEach(() => mockStore.clear());

describe('the notifications ask (AP-11)', () => {
  it('reads the OS permission without asking', async () => {
    mockPermission.status = 'undetermined';
    mockPermission.canAskAgain = true;
    expect(await pushPermissionState()).toBe('undetermined');
    mockPermission.status = 'granted';
    expect(await pushPermissionState()).toBe('granted');
    mockPermission.status = 'denied';
    mockPermission.canAskAgain = false;
    expect(await pushPermissionState()).toBe('denied');
  });

  it('remembers "Not now" for two weeks, per person', async () => {
    const now = 1_000_000;
    expect(await pushAskSnoozed('u1', now)).toBe(false);
    await snoozePushAsk('u1', now);
    expect(await pushAskSnoozed('u1', now + 1000)).toBe(true);
    expect(await pushAskSnoozed('u2', now + 1000)).toBe(false);
    expect(await pushAskSnoozed('u1', now + ASK_AGAIN_AFTER_MS)).toBe(false);
  });

  it('has the words the plan asks for, and no em-dashes', () => {
    expect(PUSH_ASK_COPY.title).toBe('Get new bookings and cancellations as they happen');
    expect(PUSH_ASK_COPY.turnOn).toBe('Turn on notifications');
    expect(PUSH_ASK_COPY.notNow).toBe('Not now');
    expect(JSON.stringify(PUSH_ASK_COPY)).not.toMatch(/\u2014/);
  });
});
