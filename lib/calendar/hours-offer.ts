/**
 * "Also open these calendars until 20:00?" (UX audit AS-4 and SE-4).
 *
 * Clients can only book where a calendar's hours and the business's hours overlap. So opening the
 * business for longer changes nothing while a calendar still finishes at 17:00, and a calendar that
 * works late sells nothing past closing time. `hours-mismatch.ts` says when hours will not sell;
 * this works out what to change on the other side, so a screen can offer it in the same step. It
 * only ever makes hours longer, and nothing here saves: a person must choose it.
 *
 * This file is the comparison and the words, with no knowledge of how either app stores hours: it
 * takes minute ranges per day. `hours-offer-stored.ts` reads the app's stored shapes into it. Copied
 * from the web's `src/lib/calendar/hours-offer.ts`: change both together, and keep it free of imports.
 */

export interface MinuteSpan {
  start: number;
  end: number;
}

/** The business's hours on one day: no limit (never set), or the open spans (none = closed). */
export type BusinessSpans = MinuteSpan[] | null;

/** One weekday ("4", Thursday) or one date ("2026-12-24"). */
export interface DayRef {
  key: string;
  /** "Thursday" or "Thu 24 Dec". */
  label: string;
}

export interface CalendarDay extends DayRef {
  calendar: MinuteSpan[];
  businessBefore: BusinessSpans;
  businessAfter: BusinessSpans;
}

export interface DayExtension extends DayRef {
  now: MinuteSpan[];
  next: MinuteSpan[];
}

export interface CalendarOffer {
  id: string;
  name: string;
  days: DayExtension[];
  /**
   * The calendar already worked less than the business did before this change (or, with several
   * calendars, the business opens on a day it used to be closed), so its shorter hours look like a
   * choice: ask gently, with nothing ticked.
   */
  looksIntended: boolean;
  /** Its hours come from "Plan your hours ahead", so they are changed there and not from the offer. */
  plannedAhead?: boolean;
}

/** Sorted, with touching and overlapping spans joined. */
export function joinSpans(spans: readonly MinuteSpan[]): MinuteSpan[] {
  const sorted = spans.filter((s) => s.end > s.start).map((s) => ({ ...s })).sort((a, b) => a.start - b.start);
  const out: MinuteSpan[] = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else out.push(span);
  }
  return out;
}

function clip(spans: readonly MinuteSpan[], from: number, to: number): MinuteSpan[] {
  return spans.map((s) => ({ start: Math.max(s.start, from), end: Math.min(s.end, to) })).filter((s) => s.end > s.start);
}

/** Every minute of `inner` is inside `outer`. */
export function spansFit(inner: readonly MinuteSpan[], outer: readonly MinuteSpan[]): boolean {
  const joined = joinSpans(outer);
  return joinSpans(inner).every((s) => joined.some((o) => s.start >= o.start && s.end <= o.end));
}

const firstStart = (spans: readonly MinuteSpan[]) => spans[0]!.start;
const lastEnd = (spans: readonly MinuteSpan[]) => spans[spans.length - 1]!.end;

/**
 * One calendar on one day, after the business opened for longer: the hours that would let clients
 * book the longer day too, or null when there is nothing to offer.
 */
export function extendCalendarDay(day: CalendarDay): (DayExtension & { followedBusiness: boolean }) | null {
  const { key, label, businessBefore, businessAfter } = day;
  // Hours that were never set, or no longer are, limit nothing: this change opened nothing up.
  if (businessBefore === null || businessAfter === null) return null;
  const before = joinSpans(businessBefore);
  const after = joinSpans(businessAfter);
  const now = joinSpans(day.calendar);
  if (after.length === 0) return null;

  if (before.length === 0) {
    // The business opens on a day it was closed. A calendar with hours that day was waiting for it.
    if (now.length > 0) return null;
    return { key, label, now, next: after, followedBusiness: true };
  }
  // A day off while the business was open is a choice, and longer hours do not change it.
  if (now.length === 0) return null;

  const later = lastEnd(after) > lastEnd(before) && lastEnd(now) < lastEnd(after);
  const earlier = firstStart(after) < firstStart(before) && firstStart(now) > firstStart(after);
  if (!later && !earlier) return null;

  const next = joinSpans([
    ...now,
    ...(later ? clip(after, lastEnd(now), Infinity) : []),
    ...(earlier ? clip(after, -Infinity, firstStart(now)) : []),
  ]);
  const followedBusiness = (!later || lastEnd(now) >= lastEnd(before)) && (!earlier || firstStart(now) <= firstStart(before));
  return { key, label, now, next, followedBusiness };
}

/** The calendars a longer business day leaves behind, the ones that kept the business's hours first. */
export function calendarOffers(
  calendars: ReadonlyArray<{ id: string; name: string; plannedAhead?: boolean; days: readonly CalendarDay[] }>,
): CalendarOffer[] {
  const offers = calendars.flatMap((calendar): CalendarOffer[] => {
    const days = calendar.days.flatMap((day) => extendCalendarDay(day) ?? []);
    if (days.length === 0) return [];
    const opensANewDay = days.some((d) => d.now.length === 0);
    return [
      {
        id: calendar.id,
        name: calendar.name,
        days: days.map(({ key, label, now, next }) => ({ key, label, now, next })),
        looksIntended: days.some((d) => !d.followedBusiness) || (opensANewDay && calendars.length > 1),
        ...(calendar.plannedAhead ? { plannedAhead: true } : {}),
      },
    ];
  });
  return [...offers.filter((o) => !o.looksIntended), ...offers.filter((o) => o.looksIntended)];
}

export interface BusinessDay extends DayRef {
  /** The hours just saved for the calendar. */
  calendar: MinuteSpan[];
  business: BusinessSpans;
  /** What the other calendars work that day, which longer business hours would open up too. */
  others?: ReadonlyArray<{ name: string; spans: MinuteSpan[] }>;
}

export interface BusinessOffer {
  days: DayExtension[];
  /** Other calendars clients could then book at times they cannot book now. */
  alsoOpens: string[];
}

/** The other way round: a calendar works outside business hours, so the business would open too. */
export function businessOffer(days: readonly BusinessDay[]): BusinessOffer | null {
  const out: DayExtension[] = [];
  const alsoOpens = new Set<string>();
  for (const day of days) {
    if (day.business === null) continue;
    const now = joinSpans(day.business);
    if (day.calendar.length === 0 || spansFit(day.calendar, now)) continue;
    const next = joinSpans([...now, ...day.calendar]);
    out.push({ key: day.key, label: day.label, now, next });
    for (const other of day.others ?? []) {
      if (sharedMinutes(other.spans, next) > sharedMinutes(other.spans, now)) alsoOpens.add(other.name);
    }
  }
  return out.length > 0 ? { days: out, alsoOpens: [...alsoOpens] } : null;
}

function sharedMinutes(a: readonly MinuteSpan[], b: readonly MinuteSpan[]): number {
  return joinSpans(a).reduce((sum, s) => sum + clip(joinSpans(b), s.start, s.end).reduce((n, c) => n + c.end - c.start, 0), 0);
}

// ── Words ────────────────────────────────────────────────────────────────────

export function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function spansText(spans: readonly MinuteSpan[]): string {
  return spans.length === 0 ? 'closed' : spans.map((s) => `${clock(s.start)} to ${clock(s.end)}`).join(' and ');
}

/** "A", "A and B", "A, B and 2 more". */
export function listText(names: readonly string[], max = 3): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length <= max) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, max - 1).join(', ')} and ${names.length - (max - 1)} more`;
}

/** "Thursday: 09:00 to 17:00 now, 09:00 to 20:00 if you change it". Days with the same hours share a line. */
export function extensionLines(days: readonly DayExtension[]): string[] {
  const groups = new Map<string, string[]>();
  for (const day of days) {
    const hours = `${spansText(day.now)} now, ${spansText(day.next)} if you change it`;
    groups.set(hours, [...(groups.get(hours) ?? []), day.label]);
  }
  return [...groups].map(([hours, labels]) => `${listText(labels, 7)}: ${hours}`);
}

/** "until 20:00", "from 08:00", "from 08:00 to 20:00" when every day moves the same way, else null. */
function movedText(days: readonly DayExtension[]): string | null {
  const texts = new Set(
    days.map(({ now, next }) => {
      if (now.length === 0) return `from ${spansText(next)}`;
      const earlier = firstStart(next) < firstStart(now);
      const later = lastEnd(next) > lastEnd(now);
      if (earlier && later) return `from ${clock(firstStart(next))} to ${clock(lastEnd(next))}`;
      if (later) return `until ${clock(lastEnd(next))}`;
      return earlier ? `from ${clock(firstStart(next))}` : '';
    }),
  );
  const [only] = texts;
  return texts.size === 1 && only ? only : null;
}

export interface CalendarOfferCopy {
  message: string;
  /** Above the calendars whose shorter hours look like a choice; null when there are none. */
  gentle: string | null;
}

/** What to say after the business's hours got longer. `total` is how many calendars the business has. */
export function calendarOfferCopy(offers: readonly CalendarOffer[], total: number): CalendarOfferCopy | null {
  if (offers.length === 0) return null;
  const behind = offers.filter((o) => !o.looksIntended);
  const only = offers.length === 1 ? offers[0]! : null;
  if (only && total === 1) {
    const day = only.days[0]!;
    const one = only.days.length === 1;
    const what =
      day.now.length === 0
        ? `Your calendar has no hours ${one ? `on ${day.label}` : 'on the days you opened'} yet, so clients cannot book then.`
        : one
          ? `Your calendar is still open ${spansText(day.now)} on ${day.label}, so clients cannot book your longer hours.`
          : `Your calendar still has its old hours on ${listText(only.days.map((d) => d.label), 7)}, so clients cannot book your longer hours.`;
    return { message: what, gentle: only.looksIntended ? 'Your calendar already had shorter hours than your business, so leave it as it is if you meant that.' : null };
  }
  const message =
    behind.length === 0
      ? 'Your longer hours are saved. Clients can book them only on calendars that are open then.'
      : behind.length === 1
        ? `${behind[0]!.name} still has the old hours, so clients cannot book ${behind[0]!.name} for your longer hours.`
        : `${listText(behind.map((o) => o.name))} still have the old hours, so clients cannot book them for your longer hours.`;
  const intended = offers.length - behind.length;
  return {
    message,
    gentle:
      intended === 0
        ? null
        : `${intended === 1 ? 'This calendar works' : 'These calendars work'} shorter hours than the business, which may be just what you want. Tick any you would like to open for longer too.`,
  };
}

/** The button for the calendars ticked: "Open Hannah until 20:00", "Open 3 calendars for longer". */
export function openCalendarsLabel(chosen: readonly CalendarOffer[], total: number): string {
  const moved = movedText(chosen.flatMap((o) => o.days)) ?? 'for longer';
  if (chosen.length === 0) return 'Open these calendars for longer';
  const who = chosen.length > 1 ? `${chosen.length} calendars` : total === 1 ? 'my calendar' : chosen[0]!.name;
  return `Also open ${who} ${moved}`;
}

/** What to say after a calendar's hours went past the business's, and the button that opens it. */
export function businessOfferCopy(offer: BusinessOffer, calendarName: string | null): { message: string; also: string | null; button: string } {
  const one = offer.days.length === 1 ? offer.days[0]! : null;
  const who = calendarName ?? 'These calendars';
  const works = calendarName ? 'works' : 'work';
  const message = one
    ? one.now.length === 0
      ? `${who} now ${works} on ${one.label}, but your business is closed then, so clients cannot book.`
      : `${who} now ${works} outside your business hours on ${one.label} (${spansText(one.now)}), so clients cannot book those times.`
    : `${who} now ${works} outside your business hours on ${listText(offer.days.map((d) => d.label), 7)}, so clients cannot book those times.`;
  return {
    message,
    also: offer.alsoOpens.length > 0 ? `Clients could then book ${listText(offer.alsoOpens)} for longer too.` : null,
    button: `Also open the business ${movedText(offer.days) ?? 'at these times'}`,
  };
}
