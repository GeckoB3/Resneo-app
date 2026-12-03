/**
 * App copy must not send people to the "web dashboard" for a job the app does (AP-2, review
 * 2 Dec 2026). Four screens did: the empty Calendar, Stripe in the services set-up, the booking
 * form with no services, and class packs in Booking settings, one of them as text styled like a
 * link that could not be tapped.
 *
 * A text scan of `app/` and `components/` (comments removed, whitespace joined, so a phrase broken
 * across JSX lines is still found). Every mention must be in the allowlist below, which names the
 * job and why it is truly web-only; and no allowlisted job may be a screen the app has in the More
 * tab (`lib/navigation/more-destinations.ts`).
 */
import { buildDestinations } from '@/lib/navigation/more-destinations';

declare const __dirname: string;
 
const { readdirSync, readFileSync, statSync } = require('fs') as {
  readdirSync: (p: string) => string[];
  readFileSync: (p: string, e: string) => string;
  statSync: (p: string) => { isDirectory: () => boolean };
};
 
const { join, relative, sep } = require('path') as {
  join: (...p: string[]) => string;
  relative: (from: string, to: string) => string;
  sep: string;
};

const ROOT = join(__dirname, '..', '..');
const DIRS = ['app', 'components'];

/** Mentions that are allowed, by file and a piece of the sentence, with the web-only job. */
const ALLOWED: { file: string; contains: string; job: string; why: string }[] = [
  {
    file: 'app/(app)/manage/compliance.tsx',
    contains: 'Check your plan on the web dashboard',
    job: 'Change plan',
    why: 'Plans are bought and changed on the web only (App Store rule 3.1.1).',
  },
  {
    file: 'app/(app)/manage/plan.tsx',
    contains: 'Manage card details, invoices, and cancellation from the web dashboard',
    job: 'Billing portal',
    why: 'The subscription billing portal is web-only (App Store rule 3.1.1).',
  },
  {
    file: 'app/(app)/manage/plan.tsx',
    contains: 'Check the web dashboard (Settings',
    job: 'Detailed SMS usage',
    why: 'The per-message SMS usage breakdown is not in the app yet.',
  },
  {
    file: 'components/availability/BookableCalendarsManager.tsx',
    contains: 'Upgrade on the web dashboard',
    job: 'Change plan',
    why: 'Upgrading the plan is web-only (App Store rule 3.1.1).',
  },
  {
    file: 'components/manage/AvailabilityBlocksSection.tsx',
    contains: 'configured on the web dashboard',
    job: 'Restaurant sittings',
    why: 'Restaurant-tier sitting and covers settings; the restaurant product is retired.',
  },
  {
    file: 'components/reports/HistorySection.tsx',
    contains: 'revenue reports are available on the web dashboard',
    job: 'Class credit and checkout revenue reports',
    why: 'These two reports are on the web only.',
  },
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.(test|spec)\./.test(name)) out.push(full);
  }
  return out;
}

/** The file's text with comments removed and all whitespace joined into single spaces. */
export function copyText(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .map((line) => (/^\s*\/\//.test(line) ? '' : line.replace(/\s\/\/\s.*$/, '')))
    .join(' ')
    .replace(/\s+/g, ' ');
}

function mentions(): { file: string; sentence: string }[] {
  const found: { file: string; sentence: string }[] = [];
  for (const dir of DIRS) {
    for (const path of walk(join(ROOT, dir))) {
      const text = copyText(readFileSync(path, 'utf8'));
      const re = /web dashboard/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        found.push({
          file: relative(ROOT, path).split(sep).join('/'),
          sentence: text.slice(Math.max(0, m.index - 120), m.index + 40),
        });
      }
    }
  }
  return found;
}

describe('"web dashboard" in app copy', () => {
  it('is only used for jobs that are truly web-only', () => {
    const unexpected = mentions().filter(
      (m) => !ALLOWED.some((a) => a.file === m.file && m.sentence.includes(a.contains)),
    );
    expect(unexpected).toEqual([]);
  });

  it('never allows a job the app has a screen for in the More tab', () => {
    const appScreens = buildDestinations({
      isAdmin: true,
      enabledModels: new Set(['unified_scheduling', 'class_session', 'event_ticket', 'resource_booking']),
      pricingTier: 'appointments_pro',
      complianceEnabled: true,
      waitlistEnabled: true,
      posEnabled: true,
      loyaltyEnabled: true,
      ordersEnabled: true,
      shopEnabled: true,
      vouchersEnabled: true,
    })
      .filter((d) => d.kind === 'route')
      .map((d) => d.label.toLowerCase());
    for (const allowed of ALLOWED) {
      expect(appScreens).not.toContain(allowed.job.toLowerCase());
    }
  });

  it('catches a phrase broken across JSX lines, and skips comments', () => {
    expect(copyText('<Text>\n  Do it on the web\n  dashboard.\n</Text>')).toContain('web dashboard');
    expect(copyText('// on the web dashboard\n/* the web dashboard */')).not.toContain('web dashboard');
  });

  it('keeps every allowlist entry in use', () => {
    const all = mentions();
    for (const allowed of ALLOWED) {
      expect(all.some((m) => m.file === allowed.file && m.sentence.includes(allowed.contains))).toBe(true);
    }
  });
});
