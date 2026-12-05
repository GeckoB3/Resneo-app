/**
 * The shared-rule fixtures (web Docs/codebase-health-plan.md §2.5): cases the web's own functions
 * answered, GENERATED in the web repo (`scripts/gen-shared-rule-fixtures.ts`) and copied to
 * `lib/shared-rules/` by its `npm run copy:shared`, with their hashes. The app keeps its own copies
 * of these rules (the form shows a deposit deadline and a visit's times before the server answers);
 * a case that fails here means the copy has drifted from the web's. Do not edit the JSON by hand.
 */
import {
  chainSegmentGapMinutes,
  chainTotalMinutes,
  recomputeMultiServiceChain,
  segmentProcessing,
  type MultiServiceSegment,
} from '@/lib/booking/multi-service-chain';
import {
  depositCancelDeadline,
  depositClientReachable,
  formatDepositDeadline,
  staffCancelIfUnpaidLabel,
  staffDepositCancelOnLine,
  staffDepositKeptLine,
  staffDepositOutcome,
} from '@/lib/booking/staff-deposit-deadline';
import type { ProcessingTimeBlock } from '@/types/services-manage';

// The Node built-ins this test needs, with local shapes rather than widening every other file's
// global types (as `lib/api/raw-fetch-guard.test.ts` does).
declare const __dirname: string;
declare function require(id: string): unknown;
const { readFileSync } = require('fs') as { readFileSync: (file: string, encoding: string) => string };
const { join } = require('path') as { join: (...parts: string[]) => string };
const { createHash } = require('crypto') as {
  createHash: (algorithm: string) => { update: (text: string, encoding: string) => { digest: (enc: string) => string } };
};

const dir = join(__dirname, '..', 'shared-rules');
const text = (name: string) => readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n');
const hashOf = (name: string) => readFileSync(join(dir, name.replace(/\.json$/, '.sha256')), 'utf8').trim();

type Hold = { status: 'Pending' | 'Booked'; depositCancelAt: string | null };
const DEPOSIT = 'staff-deposit-deadline.fixtures.json';
const deposit = JSON.parse(text(DEPOSIT)) as {
  deadline: { name: string; nowMs: number; startMs: number | null; expected: string | null }[];
  reachable: { email: string | null; phone: string | null; expected: boolean }[];
  hold: { cancelIfUnpaid: boolean | null; email: string | null; phone: string | null; nowMs: number; startMs: number | null; expected: Hold }[];
  format: { iso: string; timeZone: string | null; style: 'short' | 'long'; expected: string }[];
  words: { word: 'deposit' | 'payment'; kept: string }[];
  lines: { text: string; label: string; cancelOn: string }[];
};

describe('staff deposit deadline: the web cases', () => {
  it('match their committed hash', () => {
    expect(createHash('sha256').update(text(DEPOSIT), 'utf8').digest('hex')).toBe(hashOf(DEPOSIT));
  });
  it.each(deposit.deadline)('deadline: $name', (c) => {
    expect(depositCancelDeadline(c.nowMs, c.startMs)).toBe(c.expected);
  });
  it.each(deposit.reachable)('reachable: $email $phone', (c) => {
    expect(depositClientReachable(c.email, c.phone)).toBe(c.expected);
  });
  // The server's `staffDepositHold` against the form's reckoning: kept when the server books it now.
  // An older app sent no choice (null), which the server reads as "cancel if unpaid".
  it.each(deposit.hold)('outcome: cancel $cancelIfUnpaid, $email $phone, start $startMs', (c) => {
    const at = depositCancelDeadline(c.nowMs, c.startMs);
    const outcome = staffDepositOutcome({
      cancelIfUnpaid: c.cancelIfUnpaid !== false,
      reachable: depositClientReachable(c.email, c.phone),
      deadlineText: at ? formatDepositDeadline(at, 'Europe/London', 'short') : null,
      word: 'deposit',
    });
    expect(outcome.kept).toBe(c.expected.status === 'Booked');
    expect(outcome.cancelOn).toBe(
      c.expected.depositCancelAt ? formatDepositDeadline(c.expected.depositCancelAt, 'Europe/London', 'short') : null,
    );
  });
  it.each(deposit.format)('format: $iso in $timeZone, $style', (c) => {
    expect(formatDepositDeadline(c.iso, c.timeZone, c.style)).toBe(c.expected);
  });
  it('words', () => {
    for (const w of deposit.words) expect(staffDepositKeptLine(w.word)).toBe(w.kept);
    for (const l of deposit.lines) {
      expect(staffCancelIfUnpaidLabel(l.text)).toBe(l.label);
      expect(staffDepositCancelOnLine(l.text)).toBe(l.cancelOn);
    }
  });
});

type Seg = { durationMinutes: number; bufferMinutes: number; processingTailMinutes?: number };
const CHAIN = 'multi-service-chain.fixtures.json';
const chain = JSON.parse(text(CHAIN)) as {
  chain: { name: string; firstStart: string; segments: Seg[]; expectedStarts: string[]; expectedGaps: number[]; expectedSpan: number }[];
  gaps: { bufferMinutes: number; processingTailMinutes?: number; expected: number }[];
  processing: {
    name: string;
    service: { durationMinutes: number; blocks: ProcessingTimeBlock[] };
    variant: { durationMinutes: number; blocks: ProcessingTimeBlock[] | null } | null;
    segmentDurationMinutes: number;
    expected: { processingTimeBlocks: ProcessingTimeBlock[]; processingTailMinutes: number };
  }[];
};

/** A segment on one person's calendar, with only the timing the chain maths reads. */
const segment = (s: Seg): MultiServiceSegment =>
  ({ ...s, startTime: '00:00', practitionerId: 'p1', serviceId: 'svc' }) as unknown as MultiServiceSegment;

describe('multi-service chain: the web cases', () => {
  it('match their committed hash', () => {
    expect(createHash('sha256').update(text(CHAIN), 'utf8').digest('hex')).toBe(hashOf(CHAIN));
  });
  it.each(chain.chain)('chain: $name', (c) => {
    const segments = c.segments.map(segment);
    expect(recomputeMultiServiceChain(segments, c.firstStart).map((s) => s.startTime)).toEqual(c.expectedStarts);
    expect(c.segments.map((s) => chainSegmentGapMinutes(s))).toEqual(c.expectedGaps);
    expect(chainTotalMinutes(segments)).toBe(c.expectedSpan);
  });
  it.each(chain.gaps)('gap: buffer $bufferMinutes, tail $processingTailMinutes', (g) => {
    expect(chainSegmentGapMinutes(g)).toBe(g.expected);
  });
  it.each(chain.processing)('processing: $name at $segmentDurationMinutes min', (c) => {
    expect(
      segmentProcessing({
        service: { durationMinutes: c.service.durationMinutes, processingTimeBlocks: c.service.blocks },
        variant: c.variant ? { duration_minutes: c.variant.durationMinutes, processing_time_blocks: c.variant.blocks } : null,
        segmentDurationMinutes: c.segmentDurationMinutes,
      }),
    ).toEqual(c.expected);
  });
});
