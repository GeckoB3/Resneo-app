/**
 * One refresh after a booking changes (codebase health review, 5 Dec 2026, item 3.7).
 *
 * Writes used to pick their own keys to refresh, and 13 refreshed the booking lists without the
 * diary: undoing an import left the calendar showing removed bookings until its next poll. Every
 * booking refresh now goes through `invalidateBookingCaches` (lib/queries/invalidateBookingCaches.ts),
 * which refreshes everything a booking change can touch; a call site adds only keys of its own.
 *
 * This test reads the app's source and fails when a file invalidates, refetches or resets
 * `queryKeys.bookings` itself. The few that must are allowed by name below, with the reason. Reads
 * of the cache (`getQueriesData`, `setQueryData`, `cancelQueries`, `removeQueries`) are not
 * refreshes and are not checked.
 */
// The Node built-ins this static check needs, with local shapes rather than widening every other
// file's global types (as `lib/api/raw-fetch-guard.test.ts` does).
declare const __dirname: string;
declare function require(id: string): unknown;
const fs = require('fs') as {
  existsSync: (p: string) => boolean;
  readdirSync: (dir: string, options: { withFileTypes: true }) => { name: string; isDirectory: () => boolean }[];
  readFileSync: (file: string, encoding: string) => string;
};
const path = require('path') as {
  resolve: (...parts: string[]) => string;
  join: (...parts: string[]) => string;
  posix: { join: (...parts: string[]) => string };
};

const ROOT = path.resolve(__dirname, '..', '..');
const SOURCE_DIRS = ['app', 'components', 'lib', 'providers', 'modules', 'hooks'];

/** The helper itself. */
const HELPER = 'lib/queries/invalidateBookingCaches.ts';

/** Files that refresh `queryKeys.bookings` directly, with why the full refresh is wrong there. */
const ALLOWED: Record<string, string> = {
  'lib/queries/useBookingDetail.ts':
    'the settlement poll re-reads the bookings every few seconds while a payment settles; the full fan-out on each tick would refetch the diary, Today and the slot pickers for nothing',
  'lib/queries/useClassProducts.ts':
    'class credit packs and courses keep their own lists under the bookings prefix; editing a product changes no booking and nothing on the diary',
  'components/bookings/detail/useBookingDetailRefresh.ts':
    "pull to refresh on one booking re-reads its visit (the group-visit query); nothing was written",
  'app/(app)/classes.tsx':
    'the class timetable live refresh: a realtime event re-reads the sessions and rosters under the bookings prefix, kept narrow on purpose (refetch storm, 1 Nov 2026)',
  'providers/VenueLiveSyncProvider.tsx':
    'the realtime handler runs on every bookings row change on every phone; its fan-out is kept narrow on purpose (refetch storm, 1 Nov 2026)',
};

/** A refresh call whose key is (or spreads) `queryKeys.bookings...`, across line breaks. */
const DIRECT_REFRESH =
  /\.(?:invalidateQueries|refetchQueries|resetQueries)\(\s*\{[^}]*?queryKey:\s*\[?\s*(?:\.\.\.)?\s*queryKeys\.bookings\b/;

function sourceFiles(dir: string): string[] {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const rel = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...sourceFiles(rel));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(rel);
    }
  }
  return out;
}

const files = SOURCE_DIRS.flatMap(sourceFiles);
const refreshesBookingsDirectly = (file: string) =>
  DIRECT_REFRESH.test(fs.readFileSync(path.join(ROOT, file), 'utf8'));

describe('booking cache refresh', () => {
  it('reads the source (a guard that sees no files would pass anything)', () => {
    expect(files.length).toBeGreaterThan(200);
    expect(files).toContain(HELPER);
    expect(refreshesBookingsDirectly(HELPER)).toBe(true);
  });

  it('every booking refresh goes through invalidateBookingCaches', () => {
    const offenders = files.filter((file) => file !== HELPER && !(file in ALLOWED) && refreshesBookingsDirectly(file));
    // Call invalidateBookingCaches(queryClient, accessToken, bookingId?) instead, then add any keys
    // of your own; or, if the full refresh is truly wrong there, add the file to ALLOWED with why.
    expect(offenders).toEqual([]);
  });

  it('every allowed file still needs its exception (a stale entry hides the next one)', () => {
    const stale = Object.keys(ALLOWED).filter((file) => !files.includes(file) || !refreshesBookingsDirectly(file));
    expect(stale).toEqual([]);
  });

  it('catches the shapes it is meant to', () => {
    expect(DIRECT_REFRESH.test('void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.all() });')).toBe(true);
    expect(DIRECT_REFRESH.test('queryClient.invalidateQueries({\n  queryKey: queryKeys.bookings.detail(t, id),\n});')).toBe(true);
    expect(DIRECT_REFRESH.test("queryClient.refetchQueries({ queryKey: [...queryKeys.bookings.all(), 'groupVisit'] })")).toBe(true);
    expect(DIRECT_REFRESH.test('queryClient.invalidateQueries({ queryKey: queryKeys.bookings.all() }, { cancelRefetch: false })')).toBe(true);
    expect(DIRECT_REFRESH.test('queryClient.getQueriesData({ queryKey: queryKeys.bookings.all() })')).toBe(false);
    expect(DIRECT_REFRESH.test('queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all() })')).toBe(false);
  });
});
