/** The side a login was last confirmed on (AP-3): one login's, kept across launches, gone on sign-out. */
const mockDisk = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockDisk.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockDisk.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockDisk.delete(k)),
}));

import { getLastSide, loadLastSide, rememberLastSide, resetLastSideForTests, syncLastSideUser } from '@/lib/mode/last-side';

beforeEach(() => {
  mockDisk.clear();
  resetLastSideForTests();
});

async function relaunchAs(userId: string | null) {
  resetLastSideForTests();
  await loadLastSide();
  syncLastSideUser(userId);
}

it('is there after a relaunch, for the same login only', async () => {
  syncLastSideUser('client-1');
  rememberLastSide({ side: 'customer', canSwitch: false });
  await relaunchAs('client-1');
  expect(getLastSide()).toMatchObject({ side: 'customer', canSwitch: false });
  await relaunchAs('owner-1');
  expect(getLastSide()).toBeNull();
});

it('is forgotten on sign-out, on the phone as well', async () => {
  syncLastSideUser('client-1');
  rememberLastSide({ side: 'customer', canSwitch: false });
  syncLastSideUser(null);
  expect(getLastSide()).toBeNull();
  await relaunchAs('client-1');
  expect(getLastSide()).toBeNull();
});

it('a side confirmed while the phone is still being read wins over the older one', async () => {
  mockDisk.set('resneo_last_side_v1', JSON.stringify({ userId: 'u', side: 'staff', canSwitch: true }));
  syncLastSideUser('u');
  const reading = loadLastSide();
  rememberLastSide({ side: 'customer', canSwitch: true });
  await reading;
  expect(getLastSide()).toMatchObject({ side: 'customer' });
});

it('rubbish on the phone is ignored', async () => {
  mockDisk.set('resneo_last_side_v1', '{oops');
  await relaunchAs('u');
  expect(getLastSide()).toBeNull();
});
