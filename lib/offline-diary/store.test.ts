/**
 * The offline diary's storage (AP-7): saved encrypted, read back whole, only for the same person
 * and site, gone after 48 hours, on sign-out and on leaving a site.
 */
const mockFiles = new Map<string, string>();
const mockSecure = new Map<string, string>();

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  getInfoAsync: jest.fn(async (uri: string) => ({ exists: mockFiles.has(uri) })),
  readAsStringAsync: jest.fn(async (uri: string) => {
    const value = mockFiles.get(uri);
    if (value === undefined) throw new Error('missing');
    return value;
  }),
  writeAsStringAsync: jest.fn(async (uri: string, value: string) => {
    mockFiles.set(uri, value);
  }),
  makeDirectoryAsync: jest.fn(async () => undefined),
  readDirectoryAsync: jest.fn(async (dir: string) =>
    [...mockFiles.keys()].filter((k) => k.startsWith(dir)).map((k) => k.slice(dir.length)),
  ),
  deleteAsync: jest.fn(async (uri: string) => {
    for (const key of [...mockFiles.keys()]) if (key === uri || key.startsWith(uri)) mockFiles.delete(key);
  }),
}));

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(async (key: string) => mockSecure.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecure.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecure.delete(key);
  }),
}));

import { __setOfflineDiaryCipherForTests } from '@/lib/offline-diary/cipher';
import { OFFLINE_DIARY_VERSION, type OfflineDiarySnapshot } from '@/lib/offline-diary/snapshot';
import {
  clearAllOfflineDiaries,
  clearOfflineDiaryForSite,
  loadOfflineDiary,
  OFFLINE_DIARY_KEY_NAME,
  offlineDiaryFileName,
  offlineDiarySiteKey,
  saveOfflineDiary,
} from '@/lib/offline-diary/store';
import { nodeCipher } from '@/lib/offline-diary/test-helpers';

const NOW = new Date('2026-12-03T10:00:00Z');

function snapshot(overrides: Partial<OfflineDiarySnapshot> = {}): OfflineDiarySnapshot {
  return {
    v: OFFLINE_DIARY_VERSION,
    userId: 'user-1',
    siteKey: 'home',
    venueName: 'Aura Studio',
    timeZone: 'Europe/London',
    savedAt: '2026-12-03T09:30:00Z',
    days: [
      {
        date: '2026-12-03',
        calendars: [
          {
            id: 'cal-1',
            name: 'Jenny',
            workingHours: [{ start: '09:00', end: '17:00' }],
            bookings: [
              {
                id: 'b1',
                startTime: '10:00',
                endTime: '11:00',
                guestName: 'Imogen Whitlock',
                serviceName: 'Cut and finish',
                status: 'Booked',
                arrived: false,
                personLabel: null,
                phone: '07700 900123',
              },
            ],
            blocks: [],
          },
        ],
      },
    ],
    ...overrides,
  };
}

beforeEach(async () => {
  __setOfflineDiaryCipherForTests(nodeCipher());
  await clearAllOfflineDiaries();
  mockFiles.clear();
  mockSecure.clear();
});

afterAll(() => {
  __setOfflineDiaryCipherForTests(undefined);
});

describe('offline diary store', () => {
  it('saves and restores the same diary (round trip)', async () => {
    const saved = snapshot();
    expect(await saveOfflineDiary(saved)).toBe(true);
    expect(await loadOfflineDiary('user-1', 'home', NOW)).toEqual(saved);
  });

  it('stores only ciphertext: no client name, service or phone in the bytes on disk', async () => {
    await saveOfflineDiary(snapshot());
    const onDisk = [...mockFiles.values()].join('');
    expect(onDisk.length).toBeGreaterThan(0);
    expect(onDisk).not.toContain('Imogen');
    expect(onDisk).not.toContain('Whitlock');
    expect(onDisk).not.toContain('Cut and finish');
    expect(onDisk).not.toContain('07700');
    // Nor once decoded from base64.
    const decoded = (globalThis as unknown as { Buffer: { from: (s: string, e: string) => { toString: (e: string) => string } } }).Buffer
      .from(onDisk, 'base64')
      .toString('latin1');
    expect(decoded).not.toContain('Imogen');
  });

  it('keeps the key in SecureStore, and a random one per install', async () => {
    await saveOfflineDiary(snapshot());
    const key = mockSecure.get(OFFLINE_DIARY_KEY_NAME);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect([...mockFiles.values()].join('')).not.toContain(key);
  });

  it('cannot be read without the key (and the unreadable copy is deleted)', async () => {
    await saveOfflineDiary(snapshot());
    mockSecure.set(OFFLINE_DIARY_KEY_NAME, 'ab'.repeat(32));
    expect(await loadOfflineDiary('user-1', 'home', NOW)).toBeNull();
    expect(mockFiles.size).toBe(0);
  });

  it('is not shown, and is deleted, once older than 48 hours', async () => {
    await saveOfflineDiary(snapshot({ savedAt: '2026-12-01T09:59:00Z' }));
    expect(await loadOfflineDiary('user-1', 'home', NOW)).toBeNull();
    expect(mockFiles.size).toBe(0);
  });

  it('is still shown just inside 48 hours', async () => {
    await saveOfflineDiary(snapshot({ savedAt: '2026-12-01T10:30:00Z' }));
    expect(await loadOfflineDiary('user-1', 'home', NOW)).not.toBeNull();
  });

  it('is kept per site and per person', async () => {
    await saveOfflineDiary(snapshot({ siteKey: 'site-a' }));
    expect(await loadOfflineDiary('user-1', 'site-b', NOW)).toBeNull();
    expect(await loadOfflineDiary('user-2', 'site-a', NOW)).toBeNull();
    expect(await loadOfflineDiary('user-1', 'site-a', NOW)).not.toBeNull();
  });

  it('refuses a copy whose inside names another person, even under the right file name', async () => {
    await saveOfflineDiary(snapshot({ userId: 'user-2' }));
    const file = [...mockFiles.entries()][0];
    mockFiles.clear();
    mockFiles.set(file[0].replace(offlineDiaryFileName('user-2', 'home'), offlineDiaryFileName('user-1', 'home')), file[1]);
    expect(await loadOfflineDiary('user-1', 'home', NOW)).toBeNull();
  });

  it('is cleared on sign-out: every copy and the key', async () => {
    await saveOfflineDiary(snapshot({ siteKey: 'site-a' }));
    await saveOfflineDiary(snapshot({ siteKey: 'site-b' }));
    await clearAllOfflineDiaries();
    expect(mockFiles.size).toBe(0);
    expect(mockSecure.has(OFFLINE_DIARY_KEY_NAME)).toBe(false);
    expect(await loadOfflineDiary('user-1', 'site-a', NOW)).toBeNull();
  });

  it('a save queued before a sign-out never brings the diary back', async () => {
    const save = saveOfflineDiary(snapshot());
    const clear = clearAllOfflineDiaries();
    await Promise.all([save, clear]);
    expect(mockFiles.size).toBe(0);
  });

  it('leaving a site clears that site only', async () => {
    await saveOfflineDiary(snapshot({ siteKey: 'site-a' }));
    await saveOfflineDiary(snapshot({ siteKey: 'site-b' }));
    await clearOfflineDiaryForSite('site-a');
    expect(await loadOfflineDiary('user-1', 'site-a', NOW)).toBeNull();
    expect(await loadOfflineDiary('user-1', 'site-b', NOW)).not.toBeNull();
  });

  it('does nothing on a build without the native cipher', async () => {
    __setOfflineDiaryCipherForTests(null);
    expect(await saveOfflineDiary(snapshot())).toBe(false);
    expect(mockFiles.size).toBe(0);
    expect(await loadOfflineDiary('user-1', 'home', NOW)).toBeNull();
  });

  it('names the home site "home"', () => {
    expect(offlineDiarySiteKey(null)).toBe('home');
    expect(offlineDiarySiteKey('venue-9')).toBe('venue-9');
  });
});
