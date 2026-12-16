// GENERATED from the web's src/lib/communications/bulk-sms-quote-copy.ts by `npm run copy:shared` in the web repo.
// Do not edit by hand: change the web file and run the script, which also updates bulk-sms-quote-copy.sha256
// here, which bulk-sms-quote-copy.sync.test.ts checks.
// ---- copied from the web below this line ----
/**
 * The words for the bulk SMS cost check (16 Dec 2026): the running total under a bulk message, and
 * the confirmation before a send that would be charged. The app's bulk message sheet reads the same
 * sentences: its `lib/communications/bulk-sms-quote-copy.ts` is generated from this file by
 * `npm run copy:shared` (scripts/copy-shared.mjs), so it imports nothing. Edit here, then run it.
 *
 * The allowance is counted in SMS segments (a long text, or one with an emoji, is several), so the
 * words say "segments" wherever a number of them is meant.
 */

/** The figures the quote route returns (`POST /api/venue/messages/sms-quote`). */
export interface BulkSmsQuoteFigures {
  texts: number;
  segments_each: number;
  total_segments: number;
  included_remaining: number;
  over_allowance_segments: number;
  unit_pence: number;
  cost_pence: number;
  /** `cost_pence` as the business reads it ("£3.72"): ResNeo bills texts in pounds (`formatMoney`, GBP). */
  cost_label: string;
  free_access: boolean;
  /**
   * Why no texts will go out even though clients have phone numbers (Messages settings, the Light
   * plan's card rule, the account's SMS limits), as the end of a sentence. Null when texts can go.
   * Optional, so an older server's answer still reads.
   */
  sms_off_reason?: string | null;
}

/** What the sheet says when the cost could not be checked: it asks before texting anyway. */
export const BULK_SMS_QUOTE_UNAVAILABLE_LINES: readonly string[] = [
  'We could not check what these texts will cost right now.',
  'Texts past your plan’s included segments are charged at 6p each and added to your next invoice.',
  'You can send by email only, or try again in a moment.',
];

/** The button that texts anyway when the cost could not be checked. */
export const BULK_SMS_QUOTE_UNAVAILABLE_SEND = 'Send texts anyway';

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Whether the send would go past the included segments, so the business is asked first. */
export function bulkSmsNeedsConfirm(q: BulkSmsQuoteFigures): boolean {
  return q.texts > 0 && q.over_allowance_segments > 0 && !q.sms_off_reason;
}

/** The line under the message while it is typed. */
export function bulkSmsTotalLine(q: BulkSmsQuoteFigures): string {
  if (q.sms_off_reason) return `No texts will go out: ${q.sms_off_reason}`;
  if (q.texts === 0) return 'No texts will go out: none of these clients can be texted.';
  const head = `${plural(q.texts, 'text', 'texts')}, ${plural(q.segments_each, 'SMS segment', 'SMS segments')} each: ${plural(q.total_segments, 'segment', 'segments')} in all.`;
  if (!bulkSmsNeedsConfirm(q)) {
    return `${head} You have ${plural(q.included_remaining, 'included segment', 'included segments')} left this month.`;
  }
  if (q.free_access) {
    return `${head} Only ${plural(q.included_remaining, 'included segment is', 'included segments are')} left this month, so about ${plural(q.over_allowance_segments, 'segment', 'segments')} won’t send.`;
  }
  return `${head} ${plural(q.over_allowance_segments, 'segment goes', 'segments go')} past your included segments this month: about ${q.cost_label}.`;
}

/** The confirmation before a send that goes past the included segments. */
export function bulkSmsConfirmLines(q: BulkSmsQuoteFigures): string[] {
  const lines = [
    `This sends ${plural(q.texts, 'text', 'texts')}, ${plural(q.segments_each, 'SMS segment', 'SMS segments')} each: ${plural(q.total_segments, 'segment', 'segments')} in all.`,
  ];
  if (q.free_access) {
    lines.push(
      `You have ${plural(q.included_remaining, 'included segment', 'included segments')} left this month. Texts past them are not sent, so about ${plural(q.over_allowance_segments, 'segment', 'segments')} won’t go out.`,
    );
  } else {
    lines.push(
      `You have ${plural(q.included_remaining, 'included segment', 'included segments')} left this month, so ${plural(q.over_allowance_segments, 'segment is', 'segments are')} charged at ${q.unit_pence}p each: about ${q.cost_label}, added to your next invoice.`,
    );
  }
  lines.push('Reminders and other automatic texts use the same allowance, so the final figure can differ a little.');
  return lines;
}

/** The button that sends the texts anyway. */
export function bulkSmsPayLabel(q: BulkSmsQuoteFigures): string {
  return q.free_access ? 'Send anyway' : `Send and pay about ${q.cost_label}`;
}
