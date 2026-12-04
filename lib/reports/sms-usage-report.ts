import { newBookingsChartLabel, newBookingsPeriodLabel } from '@/lib/reports/new-bookings';
import type { SmsUsageMessage, SmsUsagePreset, SmsUsageReport, SmsUsageSort } from '@/types/reports';

/**
 * Reports, SMS usage (web `src/app/dashboard/reports/SmsUsageSection.tsx`): the request the tab
 * makes, its labels, and its CSV. The web's words, kept the same.
 */

export const SMS_USAGE_PRESETS: { id: SmsUsagePreset; label: string }[] = [
  { id: 'this_billing_period', label: 'This billing period' },
  { id: 'last_billing_period', label: 'Last billing period' },
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This week' },
  { id: 'last_week', label: 'Last week' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
];

export const SMS_USAGE_SORTS: { id: SmsUsageSort; label: string }[] = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'most_segments', label: 'Most segments first' },
];

export const SMS_USAGE_SEGMENT_FILTERS: { value: number; label: string }[] = [
  { value: 1, label: 'Any number' },
  { value: 2, label: '2 or more' },
  { value: 3, label: '3 or more' },
];

/** Longest custom range the route serves. */
export const SMS_USAGE_MAX_RANGE_DAYS = 400;

export const SMS_USAGE_FOOTNOTE =
  'A text of up to 160 characters uses 1 segment. A longer text is sent in parts of up to 153 characters, and each part is a segment. An emoji or another special character changes the whole text to a smaller size: 70 characters, or 67 for each part. To use fewer segments, shorten the messages you have written in Settings, Communications.';

export type SmsUsageRangeChoice = { kind: 'preset'; preset: SmsUsagePreset } | { kind: 'custom'; from: string; to: string };

export interface SmsUsageFilters {
  type: string;
  minSegments: number;
  search: string;
  sort: SmsUsageSort;
}

/** The query string the tab asks with (without `page`), as the web builds it. */
export function smsUsageQuery(choice: SmsUsageRangeChoice, filters: SmsUsageFilters): string {
  const p = new URLSearchParams();
  if (choice.kind === 'preset') p.set('preset', choice.preset);
  else {
    p.set('from', choice.from);
    p.set('to', choice.to);
  }
  if (filters.type) p.set('type', filters.type);
  if (filters.minSegments > 1) p.set('min_segments', String(filters.minSegments));
  if (filters.search) p.set('q', filters.search);
  if (filters.sort !== 'newest') p.set('sort', filters.sort);
  return p.toString();
}

/** The same query for one page of the list. */
export function smsUsagePageQuery(query: string, page: number): string {
  if (page <= 1) return query;
  const p = new URLSearchParams(query);
  p.set('page', String(page));
  return p.toString();
}

export function smsUsageRangeError(range: { from: string; to: string }, today: string): string | null {
  if (!range.from || !range.to) return 'Choose both dates.';
  if (range.to < range.from) return 'The end date must not be before the start date.';
  if (range.from > today) return 'Texts can only be shown up to today. Choose a start date that is not in the future.';
  const days = Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000) + 1;
  if (days > SMS_USAGE_MAX_RANGE_DAYS) return `Choose a range of up to ${SMS_USAGE_MAX_RANGE_DAYS} days.`;
  return null;
}

export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Thu 4 Dec", from a YYYY-MM-DD date (web `periodLabel(d, d, 'day')`). */
function dayLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[dow]} ${d} ${MONTHS[m - 1]}`;
}

/** "Thu 4 Dec, 14:05", with the year when the text is from another year than today. */
export function smsSentLabel(row: Pick<SmsUsageMessage, 'local_date' | 'local_time'>, today: string): string {
  const year = row.local_date.slice(0, 4) !== today.slice(0, 4) ? ` ${row.local_date.slice(0, 4)}` : '';
  return `${dayLabel(row.local_date)}${year}, ${row.local_time}`;
}

export function smsClientLabel(row: Pick<SmsUsageMessage, 'client_name' | 'client_erased' | 'recipient_phone'>): string {
  if (row.client_erased) return 'Erased client';
  return row.client_name ?? row.recipient_phone ?? 'Unknown';
}

function dmy(ymd: string, withYear: boolean): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return withYear ? `${d} ${MONTHS[m - 1]} ${y}` : `${d} ${MONTHS[m - 1]}`;
}

/** The range in the report's heading, as the web words it: "7 Nov to 7 Dec 2026". */
export function smsUsageRangeLabel(report: Pick<SmsUsageReport, 'from' | 'to'>): string {
  const { from, to } = report;
  if (from === to) return dmy(to, true);
  return `${dmy(from, from.slice(0, 4) !== to.slice(0, 4))} to ${dmy(to, true)}`;
}

export function smsUsageChartLabel(start: string, grain: SmsUsageReport['grain']): string {
  return newBookingsChartLabel(start, grain);
}

export function smsUsagePeriodLabel(start: string, end: string, grain: SmsUsageReport['grain']): string {
  return newBookingsPeriodLabel(start, end, grain);
}

/** "Showing 1 to 50 of 84 texts, 104 segments in all.", or what to say when there are none. */
export function smsUsageShowingLine(list: SmsUsageReport['messages'], filtered: boolean): string {
  if (list.total === 0) return filtered ? 'No texts match these filters.' : 'No texts were sent in this range.';
  const first = (list.page - 1) * list.page_size + 1;
  const last = Math.min(list.total, list.page * list.page_size);
  return `Showing ${first.toLocaleString('en-GB')} to ${last.toLocaleString('en-GB')} of ${plural(list.total, 'text', 'texts')}, ${plural(list.segments, 'segment', 'segments')} in all.`;
}

/** The wording's caption: "142 characters, 1 segment." plus the special-character sentence. */
export function smsWordingCaption(row: Pick<SmsUsageMessage, 'characters' | 'segments' | 'special_characters'>): string {
  return `${row.characters !== null ? `${plural(row.characters, 'character', 'characters')}, ` : ''}${plural(row.segments, 'segment', 'segments')}.${
    row.special_characters ? ' It has a special character, such as an emoji, so each segment holds fewer characters.' : ''
  }`;
}

export const SMS_ERASED_COPY = 'Their details were erased, so the wording is no longer kept.';
export const SMS_NOT_KEPT_COPY =
  'The wording of this text was not kept. Texts sent before December 2026 show their type and segments only.';

export function smsUsageCsvRows(report: SmsUsageReport, clientWord: string): string[][] {
  const header = ['Date', 'Time', clientWord, 'Number', 'Type', 'Segments', 'Characters', 'Wording'];
  return [
    header,
    ...report.messages.rows.map((r) => [
      r.local_date,
      r.local_time,
      r.client_erased ? 'Erased client' : (r.client_name ?? ''),
      r.recipient_phone ?? '',
      r.type_label,
      String(r.segments),
      r.characters === null ? '' : String(r.characters),
      r.body ?? '',
    ]),
  ];
}

export function smsUsageCsvFilename(report: Pick<SmsUsageReport, 'from' | 'to'>): string {
  return `sms-usage-${report.from}-${report.to}.csv`;
}
