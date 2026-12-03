import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useReduceMotion, motionSafe, layoutSafe } from '@/lib/motion';
import { hapticSelect } from '@/lib/haptics';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { apiFetch , ApiError } from '@/lib/api/client';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { useToast } from '@/providers/ToastProvider';

import { useAcceptUnpaidGuard } from '@/components/bookings/AcceptUnpaidSheet';
import { ShowCancelledToggle, useCancelledLines } from '@/components/bookings/CancelledLines';
import { BlockEditSheet, type BlockTarget } from '@/components/calendar/BlockEditSheet';
import { BookingDetailSheet } from '@/components/bookings/BookingDetailSheet';
import { BookingsSplitView } from '@/components/bookings/detail/BookingsSplitView';
import { isSplitViewDimensions } from '@/lib/responsive';
import { BookingSwipeRow } from '@/components/bookings/BookingSwipeRow';
import { BookingBulkBar } from '@/components/bookings/BookingBulkBar';
import { CardBulkController, type CardBulkRequest } from '@/components/bookings/CardBulkController';
import { BULK_ACTION_BAR_CLEARANCE } from '@/components/ui/BulkActionBar';
import { BookingSortSheet } from '@/components/bookings/BookingSortSheet';
import { BookingFilterSheet, type FilterOption } from '@/components/bookings/BookingFilterSheet';
import { BookingDateRangeSheet } from '@/components/bookings/BookingDateRangeSheet';
import { MonthPickerSheet } from '@/components/calendar/MonthPickerSheet';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { ErrorState } from '@/components/ui/ErrorState';
import { Fab } from '@/components/ui/Fab';
import { IconButton } from '@/components/ui/IconButton';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { SearchBar } from '@/components/ui/SearchBar';
import { Segmented } from '@/components/ui/Segmented';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';

import { newBookingActionLabel } from '@/lib/booking/terminology';
import { collapseMultiServiceVisits } from '@/lib/booking/collapseMultiServiceVisits';
import { cardStateFromRow, parseApiCardState, type ApiCardState } from '@/lib/booking/card-hold';
import {
  CARD_FILTER_OPTIONS,
  CARD_UPCOMING_DAYS,
  cardBulkAbilities,
  cardStateCounts,
  isCardBulkState,
  rowsCarryCardState,
  selectAllCardCount,
  selectAllCardOffered,
} from '@/lib/booking/card-list';
import {
  collectiveChoicesFor,
  collectiveFilterLabel,
  filterByCollective,
  type CollectiveFilter,
} from '@/lib/booking/collective-filter';
import { inferBookingRowModel } from '@/lib/booking/infer-booking-row-model';
import type { BookingModel } from '@/types/venue';
import {
  addDaysToDateStr,
  addMonthsToDateStr,
  formatDayHeading,
  formatMonthLabel,
  formatRangeLabel,
  getMonthRangeFromDate,
  getCalendarWeekFromDate,
  type DateRange,
} from '@/lib/dates/venue-dates';
import { daysBetweenDateStrs, useSharedDiaryDate } from '@/lib/dates/shared-diary-date';
import { useVenueToday } from '@/lib/dates/use-venue-today';
import { useBookingsList } from '@/lib/queries/useBookingsList';
import {
  useComplianceBookingFlags,
  type ComplianceBookingFlag,
} from '@/lib/queries/useCompliance';
import { LiveDot } from '@/components/ui/LiveDot';
import { useBookingsRange } from '@/lib/queries/useBookingsRange';
import {
  BOOKINGS_RANGE_PAGE_ROWS,
  bookingsRangeMoreNote,
  canLoadMoreBookingsInRange,
  nextBookingsRangeLimit,
} from '@/lib/booking/bookings-range-page';
import { useBlockableCalendars } from '@/lib/queries/useBlockableCalendars';
import { usePractitioners } from '@/lib/queries/usePractitioners';
import { isAppointmentFromVenue } from '@/lib/venue/venue-experience';
import { useVenueContext } from '@/providers/VenueProvider';
import { useDiaryScope } from '@/providers/ViewerAccessProvider';
import { linkedVenuesForDiary } from '@/lib/roles/roles';
import { useVenueLiveSync } from '@/lib/realtime/useVenueLiveSync';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { BookingListRow } from '@/types/booking-list';
import type { SortKey, SortDir } from '@/components/bookings/BookingSortSheet';
import { LinkedBookingDetailSheet } from '@/components/linked/LinkedBookingDetailSheet';
import { LinkedBookingListRow } from '@/components/linked/LinkedBookingListRow';
import { linkedBookingUsesExpandedDetail } from '@/lib/linked/linked-calendar-view';
import type { LinkedBookingContext } from '@/lib/linked/linked-detail-policy';
import { pingLinkedBookingView, useLinkedCalendar } from '@/lib/queries/useLinkedCalendar';
import { useStaffCollective } from '@/lib/queries/useStaffCollective';
import { collectiveBookingParams, collectiveBookingTargetFor } from '@/lib/linked/collective-booking-target';
import { useLinkedVenueContext } from '@/providers/LinkedVenueProvider';
import type { LinkedBooking, LinkedVenueCalendar } from '@/types/linked-venues';
import { showsLinkedPill } from '@/lib/venue/member-label';

type Scope = 'day' | 'week' | 'month' | 'custom';

/** Validates `?openBooking` / `?guest` deep-link ids before acting on them. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SCOPE_OPTIONS: { value: Scope; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'custom', label: 'Custom' },
];

/**
 * Booking-model filter groups for the type chip row. Practitioner + unified
 * appointments both surface as "Appointment" (mirrors bookingModelShortLabel).
 * `models` lists the inferred BookingModel values a row may carry to match.
 */
type ModelFilterKey = 'appointment' | 'event' | 'class' | 'resource';

const MODEL_FILTERS: { key: ModelFilterKey; label: string; models: BookingModel[] }[] = [
  {
    key: 'appointment',
    label: 'Appointment',
    models: ['practitioner_appointment', 'unified_scheduling'],
  },
  { key: 'event', label: 'Event', models: ['event_ticket'] },
  { key: 'class', label: 'Class', models: ['class_session'] },
  { key: 'resource', label: 'Resource', models: ['resource_booking'] },
];

/** Map an inferred BookingModel to its filter-group key (or null if ungrouped). */
function modelFilterKeyFor(model: BookingModel): ModelFilterKey | null {
  for (const group of MODEL_FILTERS) {
    if (group.models.includes(model)) return group.key;
  }
  return null;
}

/** Parse a HH:mm[:ss] booking_time to an integer hour (0–23), or null. */
function bookingHour(time: string | null | undefined): number | null {
  if (!time) return null;
  // Split on ':' rather than slice(0,2) so an unpadded "9:30:00" still parses.
  const hour = Number(time.split(':')[0]);
  return Number.isFinite(hour) ? hour : null;
}

/** Preset day time-windows (inclusive start/end hour) for the day view filter. */
const TIME_WINDOWS: { key: string; label: string; start: number; end: number }[] = [
  { key: 'morning', label: 'Morning', start: 0, end: 11 },
  { key: 'afternoon', label: 'Afternoon', start: 12, end: 16 },
  { key: 'evening', label: 'Evening', start: 17, end: 23 },
];

/** Confirmed = explicit status OR either attendance timestamp (web semantics). */
function isAttendanceConfirmed(b: BookingListRow): boolean {
  return (
    b.status === 'Confirmed' ||
    !!b.guest_attendance_confirmed_at ||
    !!b.staff_attendance_confirmed_at
  );
}

/** Summary-tile counts for the stats strip (mirrors the web dashboard `stats`). */
export type BookingSummary = {
  total: number;
  confirmed: number;
  completed: number;
  noShows: number;
};

/**
 * Day-shape totals from the in-range rows — Total / Confirmed / Completed /
 * No-shows. Pure so it can be unit-tested; mirrors the web AppointmentBookings
 * dashboard `stats` memo (confirmed via {@link isAttendanceConfirmed}).
 */
export function computeBookingSummary(rows: BookingListRow[]): BookingSummary {
  let confirmed = 0;
  let completed = 0;
  let noShows = 0;
  for (const b of rows) {
    if (isAttendanceConfirmed(b)) confirmed += 1;
    if (b.status === 'Completed') completed += 1;
    if (b.status === 'No-Show') noShows += 1;
  }
  return { total: rows.length, confirmed, completed, noShows };
}

/** Which sources contribute rows to the list: own venue + any linked venues. */
type VenueSelection = { own: boolean; linked: Set<string> };

/**
 * What the list shows before anyone touches the filter: the active linked venue
 * alone when one is in context, otherwise EVERYTHING the diary shows — this
 * venue and every linked one.
 *
 * Linked venues used to start unticked, so a booking made in the app on a
 * partner's calendar could not be found again in this list: a search for the
 * guest answered "No appointments" with nothing on screen to say a whole venue
 * had been left out (device test, 2026-09-12). The diary shows those columns by
 * default; the list now agrees with it, and the filter sheet still narrows.
 */
export function defaultVenueSelection(
  ownerVenueId: string | null | undefined,
  linkedVenueIds: readonly string[],
): VenueSelection {
  if (ownerVenueId && linkedVenueIds.includes(ownerVenueId)) {
    return { own: false, linked: new Set([ownerVenueId]) };
  }
  return { own: true, linked: new Set(linkedVenueIds) };
}

/**
 * The summary chip for a narrowed Calendars choice ("Jenny at Aura", "My venue and Light 16"), null
 * while everything is shown. Picking a partner's calendar in the diary narrows this list too, and
 * nothing on the list said so: the host's own bookings were simply missing (phone QA 2026-11-21).
 */
export function venueSelectionLabel(
  sel: VenueSelection,
  linkedVenues: readonly { venueId: string; venueName: string }[],
): string | null {
  if (linkedVenues.length === 0) return null;
  if (sel.own && linkedVenues.every((v) => sel.linked.has(v.venueId))) return null;
  const names = [
    ...(sel.own ? ['My business'] : []),
    ...linkedVenues.filter((v) => sel.linked.has(v.venueId)).map((v) => v.venueName),
  ];
  if (names.length === 0) return null;
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Linked rows are id-namespaced so the list tells them apart from own rows. */
const LINKED_ROW_PREFIX = 'linked:';

/** Map a linked venue's booking into a BookingListRow for the unified list. */
function linkedToListRow(b: LinkedBooking, venue: LinkedVenueCalendar): BookingListRow {
  const calendarName = venue.practitioners.find((p) => p.id === b.practitionerId)?.name ?? null;
  return {
    id: `${LINKED_ROW_PREFIX}${b.id}`,
    booking_date: b.bookingDate,
    booking_time: b.bookingTime,
    party_size: b.partySize ?? 1,
    status: b.status,
    // time_only redacts the guest — fall back to the venue name as the label.
    guest_name: b.guestName ?? venue.venueName,
    guest_id: b.guestId ?? null,
    guest_phone: b.guestPhone ?? null,
    guest_email: b.guestEmail ?? null,
    deposit_status: b.depositStatus ?? null,
    deposit_amount_pence: b.depositAmountPence ?? null,
    booking_model: b.bookingModel ?? null,
    booking_item_name: b.serviceName ?? null,
    practitioner_id: b.practitionerId ?? null,
    calendar_id: b.calendarId ?? null,
    calendar_name: calendarName,
    appointment_service_id: b.appointmentServiceId ?? null,
    service_item_id: b.serviceItemId ?? null,
    guest_attendance_confirmed_at: b.guestAttendanceConfirmedAt ?? null,
    staff_attendance_confirmed_at: b.staffAttendanceConfirmedAt ?? null,
    client_arrived_at: b.clientArrivedAt ?? null,
    source: b.source ?? null,
  };
}

/** A booking "needs compliance" when it has a flag whose requirement isn't satisfied. */
function needsCompliance(flag: ComplianceBookingFlag | undefined | null): boolean {
  return !!flag && flag.state !== 'satisfied';
}

/** Status filters — order mirrors the web AppointmentBookingsDashboard (Pending is second). */
const STATUS_FILTERS: { key: string; label: string; matches: (b: BookingListRow) => boolean }[] = [
  { key: 'All', label: 'All', matches: () => true },
  { key: 'Pending', label: 'Pending', matches: (b) => b.status === 'Pending' },
  {
    key: 'Booked',
    label: 'Booked',
    matches: (b) => b.status === 'Booked' && !isAttendanceConfirmed(b),
  },
  { key: 'Confirmed', label: 'Confirmed', matches: isAttendanceConfirmed },
  { key: 'Started', label: 'Started', matches: (b) => b.status === 'Seated' },
  { key: 'Completed', label: 'Completed', matches: (b) => b.status === 'Completed' },
  { key: 'Cancelled', label: 'Cancelled', matches: (b) => b.status === 'Cancelled' },
  { key: 'NoShow', label: 'No show', matches: (b) => b.status === 'No-Show' },
];

/**
 * Flattened list row — date headers are plain rows instead of SectionList
 * sticky sections. SectionList's sticky-header mounting is a known source of
 * Fabric "addViewAt: child already has a parent" native crashes on Android,
 * which made this page unopenable; a flat list avoids that machinery.
 */
type ListRow =
  | { kind: 'header'; date: string; title: string }
  | { kind: 'booking'; booking: BookingListRow };

/**
 * The dates the list covers. Custom runs from the shared day for `customSpan`
 * days, so the range moves with the day picked here, on the Calendar or with
 * "Today"; until a range is applied it is the one day.
 */
export function rangeFor(scope: Scope, anchor: string, customSpan: number | null): DateRange {
  if (scope === 'week') {
    // The Monday-to-Sunday week the day falls in, as the Calendar tab and the web show it.
    const week = getCalendarWeekFromDate(anchor);
    return { from: week.from, to: week.to };
  }
  if (scope === 'month') {
    return getMonthRangeFromDate(anchor);
  }
  if (scope === 'custom') {
    // Fall back to the single anchor day until the user picks a range.
    return customSpan === null
      ? { from: anchor, to: anchor }
      : { from: anchor, to: addDaysToDateStr(anchor, customSpan) };
  }
  return { from: anchor, to: anchor };
}

/** Apply the chosen sort within a day's array. */
function applySortWithin(rows: BookingListRow[], sortKey: SortKey, sortDir: SortDir): BookingListRow[] {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    let cmp = 0;
    switch (sortKey) {
      case 'time':
        cmp = (a.booking_time ?? '').localeCompare(b.booking_time ?? '');
        break;
      case 'client':
        cmp = (a.guest_name ?? '').localeCompare(b.guest_name ?? '');
        break;
      case 'status':
        cmp = (a.status ?? '').localeCompare(b.status ?? '');
        break;
      case 'service':
        cmp = (a.service_variant_name ?? a.booking_item_name ?? '').localeCompare(
          b.service_variant_name ?? b.booking_item_name ?? '',
        );
        break;
      case 'staff':
        cmp = (a.calendar_name ?? '').localeCompare(b.calendar_name ?? '');
        break;
      case 'deposit':
        cmp = (a.deposit_amount_pence ?? 0) - (b.deposit_amount_pence ?? 0);
        break;
      case 'type':
        cmp = (a.booking_model ?? '').localeCompare(b.booking_model ?? '');
        break;
      case 'party_size':
        cmp = (a.party_size ?? 0) - (b.party_size ?? 0);
        break;
    }
    return cmp * dir;
  });
}

/** Bulk message compose sheet — sends one message per selected booking. */
function BulkMessageSheet({
  bookings,
  onClose,
}: {
  bookings: BookingListRow[];
  onClose: () => void;
}) {
  const accessToken = useAccessToken();
  const toast = useToast();
  const [message, setMessage] = useState('');
  const [channel, setChannel] = useState<'email' | 'sms' | 'both'>('email');
  const [sending, setSending] = useState(false);

  async function handleSend() {
    if (!message.trim() || !accessToken) return;
    setSending(true);
    let failed = 0;
    for (const booking of bookings) {
      try {
        await apiFetch(`/api/venue/bookings/${booking.id}/message`, {
          accessToken,
          method: 'POST',
          body: JSON.stringify({ message: message.trim(), channel }),
        });
      } catch {
        failed += 1;
      }
    }
    setSending(false);
    const total = bookings.length;
    if (failed > 0) {
      toast.error(`${total - failed} sent, ${failed} failed.`);
    } else {
      toast.success(`Message sent to ${total} client${total === 1 ? '' : 's'}.`);
    }
    onClose();
  }

  return (
    <Sheet visible={bookings.length > 0} onClose={onClose}>
      <Text variant="subheading">Message {bookings.length} client{bookings.length === 1 ? '' : 's'}</Text>

      <View style={styles.channelRow}>
        {(['email', 'sms', 'both'] as const).map((ch) => (
          <Chip
            key={ch}
            label={ch.charAt(0).toUpperCase() + ch.slice(1)}
            selected={channel === ch}
            onPress={() => setChannel(ch)}
          />
        ))}
      </View>

      <Input
        label="Message"
        placeholder="Type your message…"
        value={message}
        onChangeText={setMessage}
        multiline
        numberOfLines={4}
        textAlignVertical="top"
      />

      <Button
        label={sending ? 'Sending…' : 'Send message'}
        variant="primary"
        fullWidth
        loading={sending}
        disabled={!message.trim() || sending}
        onPress={() => void handleSend()}
      />
      <Button label="Cancel" variant="ghost" fullWidth onPress={onClose} />
    </Sheet>
  );
}

export default function BookingsScreen() {
  const router = useRouter();
  // Deep-link params (web parity): `?openBooking=<id>` opens that booking's
  // detail sheet; `?guest=<id>` scopes the list to one guest. Push targets and
  // shared links rely on these.
  const params = useLocalSearchParams<{ openBooking?: string; guest?: string; card?: string }>();
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  // Four summary tiles need room — hide the strip on narrow phones so the
  // toolbar doesn't crowd. ~340dp fits four compact tiles comfortably.
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const showSummary = viewportWidth >= 340;
  // A wide tablet: the list on the left, the chosen booking on the right (AP-12).
  const split = isSplitViewDimensions(viewportWidth, viewportHeight);
  const { venue, terminology, pricingTier, bookingModel, featureFlags } = useVenueContext();
  const complianceEnabled = featureFlags?.resolved?.compliance_records_enabled === true;
  const enabledModels = useMemo(() => venue?.enabled_models ?? [], [venue?.enabled_models]);
  const modelFilterEnabled = enabledModels.length > 0;
  const timeZone = venue?.timezone ?? 'Europe/London';
  const isAppointment = isAppointmentFromVenue(pricingTier, bookingModel);
  const venueId = venue?.id ?? null;

  const [scope, setScope] = useState<Scope>('day');
  // Today in the venue's timezone, kept current as on the Calendar tab.
  const today = useVenueToday(timeZone);
  /*
    The day this list is on, shared with the Calendar tab: picking a day on
    either shows it on both, and it stays picked until "Today", signing in
    again, or a new day (lib/dates/shared-diary-date.ts). Day shows it, Week
    shows its Monday-to-Sunday week, Month shows its month, Custom starts on it.
  */
  const [anchor, setAnchor] = useSharedDiaryDate(today);
  const [status, setStatus] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [practitionerFilter, setPractitionerFilter] = useState<string | null>(null);
  const [serviceFilter, setServiceFilter] = useState<string | null>(null);
  // "Booked through": all, none (not through a collective page) or a collective id.
  const [collectiveFilter, setCollectiveFilter] = useState<CollectiveFilter>('all');
  const [modelFilter, setModelFilter] = useState<ModelFilterKey | null>(null);
  const [needsComplianceOnly, setNeedsComplianceOnly] = useState(false);
  // Unpaid-promotion guard for the swipe "Accept" action. Owned here, not per
  // row: it renders a Sheet, and a list of rows would each carry one.
  const acceptUnpaidGuard = useAcceptUnpaidGuard();
  const [openBookingId, setOpenBookingId] = useState<string | null>(null);
  // Guest scope from the `?guest=` deep link — filters the list to one contact.
  const [guestFilter, setGuestFilter] = useState<string | null>(null);
  // Card on file (plan §6.4): the Card filter, "Select all {n}" over it, and the bulk question.
  const [cardFilter, setCardFilter] = useState<ApiCardState | null>(null);
  const [cardSelectAll, setCardSelectAll] = useState<{ state: 'waiting' | 'not_needed'; count: number } | null>(null);
  const [cardBulkRequest, setCardBulkRequest] = useState<CardBulkRequest | null>(null);

  // --- Custom date range (Custom scope): days after the shared day, null until one is applied ---
  const [customSpan, setCustomSpan] = useState<number | null>(null);
  const [rangeSheetOpen, setRangeSheetOpen] = useState(false);
  // Tapping the date opens a calendar to pick any day (as on the Calendar tab).
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  // --- Day time-window filter (start/end hour, inclusive) on the day view ---
  const [dayHourRange, setDayHourRange] = useState<{ start: number; end: number } | null>(null);

  // --- Sort state ---
  const [sortKey, setSortKey] = useState<SortKey>('time');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [sortSheetOpen, setSortSheetOpen] = useState(false);

  // --- Unified filter sheet (status / staff / type / time / service / compliance) ---
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // --- Add menu (New booking vs Walk-in) — mirrors the Calendar tab's FAB ---
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [blockTarget, setBlockTarget] = useState<BlockTarget | null>(null);
  const blockableCalendars = useBlockableCalendars();

  // --- Bulk selection ---
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkMessageBookings, setBulkMessageBookings] = useState<BookingListRow[]>([]);
  // Measured bulk-bar height — grows when its actions wrap to a second row.
  const [bulkBarClearance, setBulkBarClearance] = useState(BULK_ACTION_BAR_CLEARANCE);
  const selectionMode = selectedIds.size > 0;

  const practitionersQuery = usePractitioners();
  const practitioners = useMemo(
    () =>
      (practitionersQuery.data?.practitioners ?? [])
        .filter((p) => p.is_active)
        .sort((a, b) => a.sort_order - b.sort_order),
    [practitionersQuery.data],
  );

  const range = useMemo(
    () => rangeFor(scope, anchor, customSpan),
    [scope, anchor, customSpan],
  );

  // PERF-2: a week, month or custom range loads 500 bookings at a time; "Load more bookings"
  // raises the limit. Back to one page whenever the range or the card filter changes.
  const rangePageKey = `${range.from}|${range.to}|${cardFilter ?? ''}`;
  const [rangeLimit, setRangeLimit] = useState({ key: rangePageKey, limit: BOOKINGS_RANGE_PAGE_ROWS });
  const activeRangeLimit = rangeLimit.key === rangePageKey ? rangeLimit.limit : BOOKINGS_RANGE_PAGE_ROWS;

  // Day uses the single-date endpoint (all statuses); week/month/custom use the range endpoint.
  const dayQuery = useBookingsList({ date: anchor, timeZone, enabled: scope === 'day' });
  const rangeQuery = useBookingsRange({
    from: range.from,
    to: range.to,
    enabled: scope !== 'day',
    cardState: cardFilter,
    limit: activeRangeLimit,
  });
  const rangeMoreLimit = scope !== 'day' && rangeQuery.data?.truncated ? (rangeQuery.data.max_rows ?? activeRangeLimit) : null;
  const activeQuery = scope === 'day' ? dayQuery : rangeQuery;

  // --- Realtime live sync ---
  const liveState = useVenueLiveSync({
    venueId,
    subscriptions: [{ table: 'bookings', filter: venueId ? `venue_id=eq.${venueId}` : undefined }],
    onRefresh: useCallback(() => void activeQuery.refetch({ cancelRefetch: false }), [activeQuery]),
    enabled: Boolean(venueId),
  });

  const rawRows = useMemo(() => activeQuery.data?.bookings ?? [], [activeQuery.data]);

  // ---- Linked venues' bookings (cross-venue) ----
  // Fetch every accessible linked venue's bookings for the visible range and
  // merge them into the list, controlled by the filter sheet's Calendars section.
  // Selection defaults to the active linked context (ownerVenueId) when set, else own.
  const { ownerVenueId } = useLinkedVenueContext();
  const linkedQuery = useLinkedCalendar({ from: range.from, to: range.to });
  // View only (roles plan §5.11): every link reads as a view-only link; untouched for everyone else.
  const diary = useDiaryScope();
  const linkedVenues = useMemo<LinkedVenueCalendar[]>(
    () => linkedVenuesForDiary(linkedQuery.data?.venues ?? [], diary),
    [linkedQuery.data?.venues, diary],
  );

  const defaultVenueSel = useMemo<VenueSelection>(
    () => defaultVenueSelection(ownerVenueId, linkedVenues.map((v) => v.venueId)),
    [ownerVenueId, linkedVenues],
  );
  const [venueSelOverride, setVenueSelOverride] = useState<VenueSelection | null>(null);
  const venueSel = venueSelOverride ?? defaultVenueSel;

  // The new-booking entry point follows the active linked context. When a
  // linked venue is active it's only offered if the link grants creation
  // (`create_edit_cancel`); the full booking form then opens scoped to it
  // (mirrors the native flow — same form, different owner venue).
  const activeLinkedVenue = useMemo(
    () => (ownerVenueId ? linkedVenues.find((v) => v.venueId === ownerVenueId) ?? null : null),
    [ownerVenueId, linkedVenues],
  );
  const canCreateBooking = !activeLinkedVenue || activeLinkedVenue.action === 'create_edit_cancel';
  // In a live collective, New and Walk-in open the form over the whole collective, as the Calendar
  // tab's toolbar does (found 2026-10-28: this tab booked only the venue's own calendars).
  const staffCollectiveQuery = useStaffCollective({ enabled: linkedVenues.length > 0 });
  const staffCollective = linkedVenues.length > 0 ? (staffCollectiveQuery.data?.collective ?? null) : null;
  const collectiveTarget = useMemo(
    () => collectiveBookingTargetFor(staffCollective, activeLinkedVenue?.venueId ?? venueId),
    [staffCollective, activeLinkedVenue?.venueId, venueId],
  );
  const openAddMenu = useCallback(() => setAddMenuOpen(true), []);
  const closeAddMenu = useCallback(() => setAddMenuOpen(false), []);
  // Open the full booking form. `intent: 'walk-in'` starts the appointment flow
  // on the walk-in path ("Start Appointment Now"), matching the Calendar tab's
  // add menu. The active linked venue (when set) scopes the form to it.
  const goToNewBooking = useCallback(
    (intent?: 'walk-in') => {
      closeAddMenu();
      const params: Record<string, string> = {};
      if (collectiveTarget) {
        Object.assign(params, collectiveBookingParams(collectiveTarget));
      } else if (activeLinkedVenue) {
        params.ownerVenueId = activeLinkedVenue.venueId;
        params.ownerVenueName = activeLinkedVenue.venueName;
      }
      if (intent) params.intent = intent;
      router.push({ pathname: '/booking/new', params });
    },
    [router, activeLinkedVenue, collectiveTarget, closeAddMenu],
  );

  const selectAllVenues = useCallback(() => {
    setVenueSelOverride({ own: true, linked: new Set(linkedVenues.map((v) => v.venueId)) });
  }, [linkedVenues]);
  const toggleOwnVenue = useCallback(() => {
    setVenueSelOverride((prev) => {
      const base = prev ?? defaultVenueSel;
      if (base.own && base.linked.size === 0) return base; // keep ≥1 source selected
      return { own: !base.own, linked: new Set(base.linked) };
    });
  }, [defaultVenueSel]);
  const toggleLinkedVenue = useCallback(
    (id: string) => {
      setVenueSelOverride((prev) => {
        const base = prev ?? defaultVenueSel;
        const next = new Set(base.linked);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        if (!base.own && next.size === 0) return base; // keep ≥1 source selected
        return { own: base.own, linked: next };
      });
    },
    [defaultVenueSel],
  );

  // Selected-linked bookings → BookingListRow rows + a meta map for read-only
  // detail routing (the list tap opens LinkedBookingDetailSheet).
  const { linkedRows, linkedMetaById } = useMemo(() => {
    const rows: BookingListRow[] = [];
    const meta = new Map<string, { venue: LinkedVenueCalendar; booking: LinkedBooking }>();
    for (const v of linkedVenues) {
      if (!venueSel.linked.has(v.venueId)) continue;
      for (const b of v.bookings) {
        const row = linkedToListRow(b, v);
        rows.push(row);
        meta.set(row.id, { venue: v, booking: b });
      }
    }
    return { linkedRows: rows, linkedMetaById: meta };
  }, [linkedVenues, venueSel]);

  // Own (unless deselected) + selected-linked rows feed every downstream memo.
  const mergedRows = useMemo(
    () => (venueSel.own ? [...rawRows, ...linkedRows] : linkedRows),
    [venueSel.own, rawRows, linkedRows],
  );

  // Read-only linked-booking detail (list is view-only; manage on the Calendar tab).
  const [linkedSheet, setLinkedSheet] = useState<
    { venue: LinkedVenueCalendar; booking: LinkedBooking } | null
  >(null);
  /**
   * A full-details link's booking, open in the full panel the calendar tab
   * uses (web parity: any full-details link opens the native detail, the
   * grant deciding what it offers); a time-only link keeps the small sheet.
   */
  const [linkedDetail, setLinkedDetail] = useState<{
    booking: LinkedBooking;
    venue: LinkedVenueCalendar;
    linked: LinkedBookingContext;
  } | null>(null);
  // For the read-audit ping a linked booking's detail sends (web parity).
  const accessToken = useAccessToken();
  const openLinkedBooking = useCallback(
    (venue: LinkedVenueCalendar, booking: LinkedBooking) => {
      if (!linkedBookingUsesExpandedDetail(venue)) {
        setLinkedSheet({ venue, booking });
        return;
      }
      pingLinkedBookingView(booking.id, accessToken);
      setLinkedDetail({
        booking,
        venue,
        linked: {
          act: venue.action,
          venueId: venue.venueId,
          venueName: venue.venueName,
          pii: venue.pii,
          practitionerName:
            venue.practitioners.find((p) => p.id === booking.practitionerId)?.name ?? null,
        },
      });
    },
    [accessToken],
  );

  // Service label for the open booking's detail sheet. The detail GET omits the
  // base service name for plain (non-variant) services, so hand the list row's
  // resolved label through to keep the service visible in the hero.
  const openServiceName = useMemo(() => {
    if (!openBookingId) return null;
    const row = rawRows.find((r) => r.id === openBookingId);
    return row?.service_variant_name?.trim() || row?.booking_item_name?.trim() || null;
  }, [openBookingId, rawRows]);

  // Practitioner/calendar name for the open booking — the detail GET omits
  // `practitioner_name`, so pass the list row's `calendar_name` through to keep
  // the "with {staff}" line populated in the hero.
  const openCalendarName = useMemo(() => {
    if (!openBookingId) return null;
    return rawRows.find((r) => r.id === openBookingId)?.calendar_name?.trim() || null;
  }, [openBookingId, rawRows]);

  // Per-booking compliance flags — a small dot on each row. Gated on the
  // compliance feature flag; built from all loaded rows for the period.
  const complianceFlagIds = useMemo(
    () => (complianceEnabled ? rawRows.map((r) => r.id) : []),
    [complianceEnabled, rawRows],
  );
  const complianceFlags = useComplianceBookingFlags(complianceFlagIds).data?.flags;

  const searchedRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    let rows = mergedRows;

    // Guest scope (from `?guest=`) — narrow to a single contact's bookings.
    if (guestFilter) {
      rows = rows.filter((b) => b.guest_id === guestFilter);
    }

    // Booked through: narrows this venue's own bookings only; linked venues'
    // rows pass through, as on the web where they are a separate list.
    if (collectiveFilter !== 'all') {
      rows = filterByCollective(rows, collectiveFilter, (id) => linkedMetaById.has(id));
    }

    if (practitionerFilter) {
      rows = rows.filter(
        (b) => (b.practitioner_id ?? b.calendar_id) === practitionerFilter,
      );
    }

    // Service filter — matches both model types (appointment_service_id or service_item_id).
    if (serviceFilter) {
      rows = rows.filter(
        (b) =>
          b.appointment_service_id === serviceFilter ||
          b.service_item_id === serviceFilter,
      );
    }

    // Booking-model type filter — group the inferred model and compare keys.
    if (modelFilter) {
      rows = rows.filter((b) => modelFilterKeyFor(inferBookingRowModel(b)) === modelFilter);
    }

    // Day time-window filter — keep rows whose hour is within [start, end] inclusive.
    if (dayHourRange) {
      rows = rows.filter((b) => {
        const hour = bookingHour(b.booking_time);
        return hour !== null && hour >= dayHourRange.start && hour <= dayHourRange.end;
      });
    }

    // Card filter (card-on-file plan §6.4): rows from an older server read their deposit status.
    if (cardFilter) {
      rows = rows.filter((b) => cardStateFromRow(b) === cardFilter);
    }

    // Needs-compliance filter — bookings whose compliance requirement is unmet.
    if (needsComplianceOnly) {
      rows = rows.filter((b) => needsCompliance(complianceFlags?.[b.id]));
    }

    if (!term) {
      return rows;
    }

    // Extended search: name, phone, email, booking item name, booking ID (with/without hyphens).
    return rows.filter((b) => {
      const idNorm = (b.id ?? '').replace(/-/g, '');
      return (
        (b.guest_name ?? '').toLowerCase().includes(term) ||
        (b.guest_phone ?? '').toLowerCase().includes(term) ||
        (b.guest_email ?? '').toLowerCase().includes(term) ||
        (b.booking_item_name ?? '').toLowerCase().includes(term) ||
        (b.id ?? '').toLowerCase().includes(term) ||
        idNorm.includes(term.replace(/-/g, ''))
      );
    });
  }, [
    mergedRows,
    search,
    guestFilter,
    collectiveFilter,
    linkedMetaById,
    practitionerFilter,
    serviceFilter,
    modelFilter,
    dayHourRange,
    needsComplianceOnly,
    complianceFlags,
    cardFilter,
  ]);

  // Collapse multi-service visits (shared group_booking_id, no per-person label)
  // to a single representative row BEFORE counting/grouping, so one guest's
  // back-to-back services show as one bar and don't inflate the summary counts.
  // Group bookings (people with a person_label) and standalone rows pass through.
  // The detail still shows every segment via useGroupVisit/GroupVisitCards.
  const collapsedRows = useMemo(
    () => collapseMultiServiceVisits(searchedRows),
    [searchedRows],
  );

  // Summary stats strip — Total / Confirmed / Completed / No-shows over the
  // collapsed, searched rows (the set the user is looking at).
  const cancelled = useCancelledLines(collapsedRows, status === 'Cancelled'); // DD-17: held back until asked for
  const summary = useMemo(() => computeBookingSummary(cancelled.live), [cancelled.live]);

  // Count of loaded rows needing compliance — drives the chip tally + visibility.
  const complianceNeedsCount = useMemo(() => {
    if (!complianceEnabled || !complianceFlags) return 0;
    return rawRows.reduce(
      (n, b) => (needsCompliance(complianceFlags[b.id]) ? n + 1 : n),
      0,
    );
  }, [complianceEnabled, complianceFlags, rawRows]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const option of STATUS_FILTERS) {
      if (option.key === 'All') continue;
      map[option.key] = collapsedRows.filter(option.matches).length;
    }
    return map;
  }, [collapsedRows]);

  const filteredRows = useMemo(() => {
    const option = STATUS_FILTERS.find((o) => o.key === status);
    if (!option || option.key === 'All') return cancelled.visible;
    return collapsedRows.filter(option.matches);
  }, [collapsedRows, status, cancelled.visible]);

  // Per-model tallies for the type chip row — counted before the model filter
  // is applied so each chip shows the full count for its group (web parity).
  const modelChips = useMemo(() => {
    if (!modelFilterEnabled) return [];
    const enabledKeys = new Set(
      enabledModels.map((m) => modelFilterKeyFor(m)).filter((k): k is ModelFilterKey => k !== null),
    );
    const tally: Record<ModelFilterKey, number> = {
      appointment: 0,
      event: 0,
      class: 0,
      resource: 0,
    };
    for (const row of rawRows) {
      const key = modelFilterKeyFor(inferBookingRowModel(row));
      if (key) tally[key] += 1;
    }
    return MODEL_FILTERS.filter((g) => enabledKeys.has(g.key) || tally[g.key] > 0).map((g) => ({
      ...g,
      count: tally[g.key],
    }));
  }, [modelFilterEnabled, enabledModels, rawRows]);

  const showDateHeaders = scope !== 'day';

  const listRows = useMemo<ListRow[]>(() => {
    const byDate = new Map<string, BookingListRow[]>();
    for (const booking of filteredRows) {
      const list = byDate.get(booking.booking_date) ?? [];
      list.push(booking);
      byDate.set(booking.booking_date, list);
    }
    const out: ListRow[] = [];
    for (const [date, data] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      if (showDateHeaders) {
        out.push({ kind: 'header', date, title: formatDayHeading(date) });
      }
      for (const booking of applySortWithin(data, sortKey, sortDir)) {
        out.push({ kind: 'booking', booking });
      }
    }
    return out;
  }, [filteredRows, sortKey, sortDir, showDateHeaders]);

  const label =
    scope === 'day'
      ? formatDayHeading(anchor)
      : scope === 'week'
        ? formatRangeLabel(range.from, range.to)
        : scope === 'custom'
          ? customSpan !== null
            ? formatRangeLabel(range.from, range.to)
            : 'Pick a date range'
          : formatMonthLabel(anchor);

  const step = useCallback(
    (direction: -1 | 1) => {
      setAnchor((current) => {
        if (scope === 'week') return addDaysToDateStr(current, direction * 7);
        if (scope === 'month') return addMonthsToDateStr(current, direction);
        return addDaysToDateStr(current, direction);
      });
    },
    [scope, setAnchor],
  );

  // Back to today. In Custom the range keeps its length and starts today.
  const goToday = useCallback(() => {
    hapticSelect();
    setAnchor(today);
  }, [setAnchor, today]);
  const isToday = anchor === today;

  const openBooking = useCallback((id: string) => setOpenBookingId(id), []);

  // Consume `?openBooking` / `?guest` once each. The router keeps params around
  // across re-renders, so track what we've handled and strip them after acting
  // (mirrors the web, which deletes the param after opening the booking).
  const consumedParamsRef = useRef<{ openBooking?: string; guest?: string; card?: string }>({});
  const openBookingParam = typeof params.openBooking === 'string' ? params.openBooking : null;
  const guestParam = typeof params.guest === 'string' ? params.guest : null;
  const cardParam = typeof params.card === 'string' ? params.card : null;
  useEffect(() => {
    const clear: Record<string, undefined> = {};

    // Forget a param once it has gone. The ref exists so the effect fires ONCE
    // per arrival, but `router.setParams` strips the param immediately after —
    // so without this the id stayed remembered for the life of the tab (which is
    // the whole session), and following the SAME link again did nothing at all.
    // A re-sent confirmation link, a pinned shortcut, or a colleague resharing a
    // booking would silently fail to open it.
    if (!openBookingParam) consumedParamsRef.current.openBooking = undefined;
    if (!guestParam) consumedParamsRef.current.guest = undefined;
    if (!cardParam) consumedParamsRef.current.card = undefined;

    if (openBookingParam && consumedParamsRef.current.openBooking !== openBookingParam) {
      consumedParamsRef.current.openBooking = openBookingParam;
      if (UUID_RE.test(openBookingParam)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot deep-link consume (guarded by consumedParamsRef)
        setOpenBookingId(openBookingParam);
      }
      clear.openBooking = undefined;
    }

    if (cardParam && consumedParamsRef.current.card !== cardParam) {
      consumedParamsRef.current.card = cardParam;
      const state = parseApiCardState(cardParam);
      if (state) {
        // "View" on the home card: every upcoming booking in that state, from today onwards.
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot deep-link consume (guarded by consumedParamsRef)
        setCardFilter(state);
        setAnchor(today);
        setCustomSpan(CARD_UPCOMING_DAYS);
        setScope('custom');
      }
      clear.card = undefined;
    }

    if (guestParam && consumedParamsRef.current.guest !== guestParam) {
      consumedParamsRef.current.guest = guestParam;
      // Keep the guest scope sticky in state; the URL param itself is one-shot.
      setGuestFilter(UUID_RE.test(guestParam) ? guestParam : null);
      clear.guest = undefined;
    }

    if (Object.keys(clear).length > 0) {
      // Strip the consumed params so a back/refresh doesn't re-trigger them.
      router.setParams(clear);
    }
  }, [openBookingParam, guestParam, cardParam, router, setAnchor, today]);

  const toggleSelect = useCallback((id: string) => {
    setCardSelectAll(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setCardSelectAll(null);
  }, []);

  const handleMessageSelected = useCallback((bookings: BookingListRow[]) => {
    setBulkMessageBookings(bookings);
  }, []);

  // Bulk selection acts on OWN bookings only — linked rows are read-only here.
  const ownFilteredRows = useMemo(
    () => filteredRows.filter((b) => !b.id.startsWith(LINKED_ROW_PREFIX)),
    [filteredRows],
  );

  const selectedRows = useMemo(
    () => ownFilteredRows.filter((b) => selectedIds.has(b.id)),
    [ownFilteredRows, selectedIds],
  );

  // Select-all over the currently-visible OWN booking rows (the bulk-bar set).
  const allSelected = useMemo(
    () => ownFilteredRows.length > 0 && ownFilteredRows.every((b) => selectedIds.has(b.id)),
    [ownFilteredRows, selectedIds],
  );

  const toggleSelectAll = useCallback(() => {
    setSelectedIds(allSelected ? new Set() : new Set(ownFilteredRows.map((b) => b.id)));
  }, [allSelected, ownFilteredRows]);

  const renderItem = useCallback(
    ({ item }: { item: ListRow }) => {
      if (item.kind === 'header') {
        return (
          <View style={[styles.sectionHeader, { backgroundColor: colors.background }]}>
            <Text variant="overline" tone="muted">
              {item.title}
            </Text>
          </View>
        );
      }
      const linkedMeta = linkedMetaById.get(item.booking.id);
      return (
        <Animated.View
          entering={motionSafe(FadeInDown.duration(180), reduceMotion)}
          layout={layoutSafe(LinearTransition.springify(), reduceMotion)}>
          {linkedMeta ? (
            <LinkedBookingListRow
              booking={linkedMeta.booking}
              venueName={linkedMeta.venue.venueName}
              visibility={linkedMeta.venue.visibility}
              onPress={() => openLinkedBooking(linkedMeta.venue, linkedMeta.booking)}
            />
          ) : (
            <BookingSwipeRow
              booking={item.booking}
              isAppointment={isAppointment}
              onPress={openBooking}
              onLongPress={toggleSelect}
              selected={selectedIds.has(item.booking.id)}
              current={split && openBookingId === item.booking.id}
              selectionMode={selectionMode}
              complianceFlag={complianceFlags?.[item.booking.id]}
              onUnpaidPromotion={acceptUnpaidGuard.intercept}
            />
          )}
        </Animated.View>
      );
    },
    [
      isAppointment,
      openBooking,
      openLinkedBooking,
      toggleSelect,
      selectedIds,
      selectionMode,
      complianceFlags,
      colors.background,
      reduceMotion,
      linkedMetaById,
      acceptUnpaidGuard.intercept,
      split,
      openBookingId,
    ],
  );

  const keyExtractor = useCallback(
    (item: ListRow) =>
      item.kind === 'header' ? `header-${item.date}` : item.booking.id,
    [],
  );

  // Any sheet-managed filter active — drives the Filters button highlight and
  // the in-sheet "Reset". Status is included now that it lives in the sheet.
  const sheetFiltersActive =
    status !== 'All' ||
    practitionerFilter !== null ||
    serviceFilter !== null ||
    collectiveFilter !== 'all' ||
    modelFilter !== null ||
    dayHourRange !== null ||
    needsComplianceOnly ||
    cardFilter !== null;

  // Search + the guest deep-link scope count too — both shown as removable
  // summary chips below the toolbar so an applied scope stays visible.
  // A narrowed Calendars choice (often from picking a partner's calendar in the diary) shows too.
  const venueScopeLabel = venueSelectionLabel(venueSel, linkedVenues);
  const anyFilterActive =
    sheetFiltersActive || search.trim().length > 0 || guestFilter !== null || venueScopeLabel !== null;

  // Name for the guest-scope chip — resolved from any loaded row for that guest.
  const guestFilterName = useMemo(() => {
    if (!guestFilter) return null;
    return rawRows.find((b) => b.guest_id === guestFilter)?.guest_name ?? null;
  }, [guestFilter, rawRows]);

  const resetSheetFilters = useCallback(() => {
    setStatus('All');
    setPractitionerFilter(null);
    setServiceFilter(null);
    setCollectiveFilter('all');
    setModelFilter(null);
    setDayHourRange(null);
    setNeedsComplianceOnly(false);
    setCardFilter(null);
    setCardSelectAll(null);
  }, []);

  const clearAllFilters = useCallback(() => {
    setSearch('');
    setGuestFilter(null);
    resetSheetFilters();
    if (venueScopeLabel !== null) selectAllVenues();
  }, [resetSheetFilters, venueScopeLabel, selectAllVenues]);

  // Option lists for the unified sheet (status counts mirror the old chip row).
  const statusOptions = useMemo<FilterOption[]>(
    () =>
      STATUS_FILTERS.map((option) => ({
        key: option.key,
        label: option.label,
        count: option.key === 'All' ? collapsedRows.length : (counts[option.key] ?? 0),
      })),
    [counts, collapsedRows.length],
  );
  const typeOptions = useMemo<FilterOption[]>(
    () => modelChips.map((g) => ({ key: g.key, label: g.label, count: g.count })),
    [modelChips],
  );

  // Labels for the removable summary chips (resolve keys → display text).
  const statusLabel = STATUS_FILTERS.find((o) => o.key === status)?.label ?? status;

  // The Card filter (card-on-file plan §6.4): shown once the server answers card states. Counts
  // are left off while a card filter is on, because the server then sends only those rows.
  const ownRowsForCard = venueSel.own ? rawRows : [];
  const showCardFilter = cardFilter !== null || rowsCarryCardState(ownRowsForCard);
  const cardOptions = useMemo<FilterOption[]>(() => {
    const counts = cardStateCounts(rawRows);
    return CARD_FILTER_OPTIONS.map((o) => ({
      key: o.key,
      label: o.label,
      count: cardFilter === null ? counts[o.key] : undefined,
    }));
  }, [rawRows, cardFilter]);
  const cardFilterLabel = CARD_FILTER_OPTIONS.find((o) => o.key === cardFilter)?.label ?? null;

  // What the ticked rows allow, and "Select all {n} bookings" over the Card filter (§4.16).
  const cardAbilities = useMemo(() => cardBulkAbilities(selectedRows), [selectedRows]);
  // "Select all" sends only the Card filter and the dates, so it is offered only while nothing else
  // narrows the list (a stylist, a search...), and one already chosen stops counting once something
  // does (2026-11-19: it reached other stylists' clients).
  const filtersBesidesCardActive =
    status !== 'All' ||
    practitionerFilter !== null ||
    serviceFilter !== null ||
    collectiveFilter !== 'all' ||
    modelFilter !== null ||
    dayHourRange !== null ||
    needsComplianceOnly ||
    search.trim().length > 0 ||
    guestFilter !== null;
  const cardSelectAllAllowed = selectAllCardOffered({
    cardFilter,
    ownVenue: venueSel.own,
    otherFiltersActive: filtersBesidesCardActive,
  });
  const activeCardSelectAll = cardSelectAllAllowed ? cardSelectAll : null;
  const selectAllCardTotal = useMemo(
    () =>
      cardSelectAllAllowed && isCardBulkState(cardFilter) ? selectAllCardCount(rawRows, cardFilter, range) : 0,
    [cardSelectAllAllowed, cardFilter, rawRows, range],
  );
  const startCardBulk = useCallback(
    (action: CardBulkRequest['action']) => {
      if (activeCardSelectAll) {
        setCardBulkRequest({
          action,
          count: activeCardSelectAll.count,
          selection: {
            filter: { card_state: activeCardSelectAll.state, from_date: range.from, to_date: range.to },
            expectedCount: activeCardSelectAll.count,
          },
        });
        return;
      }
      const ids =
        action === 'confirm_without_card'
          ? cardAbilities.waitingIds
          : [...cardAbilities.waitingIds, ...cardAbilities.notNeededIds];
      if (ids.length === 0) return;
      setCardBulkRequest({ action, count: ids.length, selection: { bookingIds: ids } });
    },
    [activeCardSelectAll, cardAbilities, range],
  );
  const practitionerName = practitioners.find((p) => p.id === practitionerFilter)?.name;
  const typeLabel = MODEL_FILTERS.find((g) => g.key === modelFilter)?.label;
  const timeLabel = TIME_WINDOWS.find(
    (w) => w.start === dayHourRange?.start && w.end === dayHourRange?.end,
  )?.label;

  const staffFilterAvailable = isAppointment && practitioners.length > 1;

  // The collectives this venue's loaded bookings came through. Empty hides the
  // "Booked through" section, as on the web.
  const collectiveChoices = useMemo(
    () => collectiveChoicesFor(rawRows, collectiveFilter),
    [rawRows, collectiveFilter],
  );
  const collectiveLabel = collectiveFilterLabel(collectiveFilter, collectiveChoices);

  // Custom scope without a chosen range yet — prompt the picker instead of
  // navigating days. Reset the day-window filter when leaving the day scope.
  const handleScopeChange = useCallback((next: Scope) => {
    setScope(next);
    if (next !== 'day') {
      setDayHourRange(null);
    }
    if (next === 'custom') {
      setRangeSheetOpen((wasOpen) => wasOpen || customSpan === null);
    }
  }, [customSpan]);

  return (
    <Screen padded={false} bottomInset={false}>
      <BookingsSplitView split={split} bookingId={openBookingId} onClear={() => setOpenBookingId(null)}>
      <ErrorBoundary label="appointments">
      <View style={[styles.toolbar, { borderBottomColor: colors.border }]}>
        <Segmented value={scope} onChange={handleScopeChange} options={SCOPE_OPTIONS} />

        <View style={styles.dateNav}>
          {/* Custom range has no day-stepping — tap the label to edit the range. */}
          {scope === 'custom' ? null : <NavButton dir="left" onPress={() => step(-1)} />}
          {/* Tapping the date opens a calendar to jump to any day (the range sheet in
              Custom). The Today pill, shown whenever the list is off today, goes back. */}
          <Pressable
            onPress={() => {
              hapticSelect();
              if (scope === 'custom') setRangeSheetOpen(true);
              else setDatePickerOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={scope === 'custom' ? 'Edit the date range' : 'Pick a date to jump to'}
            style={({ pressed }) => [styles.dateLabel, { opacity: pressed ? 0.55 : 1 }]}>
            <View style={styles.dateLabelInner}>
              <Text variant="subheading" numberOfLines={1}>
                {label}
              </Text>
              <LiveDot state={liveState} />
            </View>
          </Pressable>
          {!isToday ? (
            <Animated.View
              entering={motionSafe(FadeIn.duration(160), reduceMotion)}
              exiting={motionSafe(FadeOut.duration(120), reduceMotion)}>
              <Pressable
                onPress={goToday}
                accessibilityRole="button"
                accessibilityLabel="Jump to today"
                style={({ pressed }) => [
                  styles.todayPill,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}>
                <Text variant="label" color={colors.brand}>
                  Today
                </Text>
              </Pressable>
            </Animated.View>
          ) : null}
          {scope === 'custom' ? null : <NavButton dir="right" onPress={() => step(1)} />}
        </View>

        {/* Search + sort/filter controls — both live in the SearchBar's trailing slot. */}
        <SearchBar
          placeholder="Search name, phone, email…"
          value={search}
          onChangeText={setSearch}
          right={
            <View style={styles.toolbarIcons}>
              {/* Sort is a pair of up/down arrows on every platform. Material's
                  `sort` glyph is three horizontal lines, near-identical to the
                  filter button's `filter_list` beside it, and the owner kept
                  tapping the wrong one (2026-09-06); `swap_vert` matches the
                  iOS arrows and the design-system sample. */}
              <IconButton
                icon={{ ios: 'arrow.up.arrow.down', android: 'swap_vert', web: 'swap_vert' }}
                accessibilityLabel="Sort bookings"
                variant="bordered"
                active={sortKey !== 'time'}
                iconSize={18}
                onPress={() => setSortSheetOpen(true)}
              />
              <IconButton
                icon={{
                  ios: 'line.3.horizontal.decrease.circle',
                  android: 'filter_list',
                  web: 'filter_list',
                }}
                accessibilityLabel="Filter bookings"
                variant="bordered"
                active={sheetFiltersActive}
                iconSize={18}
                onPress={() => setFilterSheetOpen(true)}
              />
            </View>
          }
        />

        {/* Active-filter summary — removable chips for whatever is applied, so the
            applied filters stay visible now that the controls live in the sheet. */}
        {anyFilterActive ? (
          <View style={styles.activeFilterRow}>
            {venueScopeLabel !== null ? (
              <Chip
                label={venueScopeLabel}
                selected
                onPress={selectAllVenues}
                onRemove={selectAllVenues}
              />
            ) : null}
            {guestFilter !== null ? (
              <Chip
                label={guestFilterName ?? 'Client'}
                selected
                onPress={() => setGuestFilter(null)}
                onRemove={() => setGuestFilter(null)}
              />
            ) : null}
            {status !== 'All' ? (
              <Chip
                label={statusLabel}
                selected
                onPress={() => setStatus('All')}
                onRemove={() => setStatus('All')}
              />
            ) : null}
            {practitionerFilter !== null ? (
              <Chip
                label={practitionerName ?? 'Staff'}
                selected
                onPress={() => setPractitionerFilter(null)}
                onRemove={() => setPractitionerFilter(null)}
              />
            ) : null}
            {modelFilter !== null ? (
              <Chip
                label={typeLabel ?? 'Type'}
                selected
                onPress={() => setModelFilter(null)}
                onRemove={() => setModelFilter(null)}
              />
            ) : null}
            {dayHourRange !== null ? (
              <Chip
                label={timeLabel ?? 'Time'}
                selected
                onPress={() => setDayHourRange(null)}
                onRemove={() => setDayHourRange(null)}
              />
            ) : null}
            {serviceFilter !== null ? (
              <Chip
                label="Service"
                selected
                onPress={() => setServiceFilter(null)}
                onRemove={() => setServiceFilter(null)}
              />
            ) : null}
            {collectiveLabel !== null ? (
              <Chip
                label={collectiveLabel}
                selected
                onPress={() => setCollectiveFilter('all')}
                onRemove={() => setCollectiveFilter('all')}
              />
            ) : null}
            {cardFilterLabel !== null ? (
              <Chip
                label={cardFilterLabel}
                selected
                onPress={() => setCardFilter(null)}
                onRemove={() => setCardFilter(null)}
              />
            ) : null}
            {needsComplianceOnly ? (
              <Chip
                label="Needs compliance"
                selected
                selectedColor="#E11D48"
                onPress={() => setNeedsComplianceOnly(false)}
                onRemove={() => setNeedsComplianceOnly(false)}
              />
            ) : null}
            <Chip label="Clear all" onPress={clearAllFilters} onRemove={clearAllFilters} />
          </View>
        ) : null}
      </View>

      {/* Summary stats strip — Total / Confirmed / Completed / No-shows for the
          current scope (web parity). Hidden while selecting and on narrow phones. */}
      {/* Bulk card actions: the question, then the result with Undo (card-on-file plan §4.16). */}
      <CardBulkController
        request={cardBulkRequest}
        onDone={() => {
          setCardBulkRequest(null);
          clearSelection();
        }}
        onCancel={() => setCardBulkRequest(null)}
      />

      {showSummary && !selectionMode && !activeQuery.isLoading && !activeQuery.isError ? (
        <BookingSummaryStats summary={summary} />
      ) : null}
      {!selectionMode && !activeQuery.isLoading && !activeQuery.isError ? <ShowCancelledToggle lines={cancelled} /> : null}

      {activeQuery.isLoading ? (
        <View style={styles.listContent}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={[styles.skeletonRow, { borderColor: colors.border }]}>
              <Skeleton width={40} height={16} />
              <View style={styles.skeletonMain}>
                <Skeleton width="55%" height={14} />
                <Skeleton width="35%" height={12} />
              </View>
              <Skeleton width={68} height={20} radius={radius.pill} />
            </View>
          ))}
        </View>
      ) : activeQuery.isError ? (
        <ErrorState
          message={
            activeQuery.error instanceof ApiError
              ? activeQuery.error.message
              : activeQuery.error?.message ?? 'Could not load bookings.'
          }
          onRetry={() => void activeQuery.refetch()}
        />
      ) : (
        <FlatList
          data={listRows}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            // Keep the last rows clear of the floating bulk bar while selecting.
            selectionMode ? { paddingBottom: bulkBarClearance } : null,
          ]}
          ItemSeparatorComponent={ItemSeparator}
          // W8.4 virtualization tuning — mixed header/booking rows are
          // variable-height (multi-line subtitles), so no getItemLayout.
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          ListFooterComponent={
            rangeMoreLimit != null ? (
              <View style={styles.rangeMore} accessibilityRole="summary">
                <Text variant="caption" tone="muted">
                  {bookingsRangeMoreNote(rangeMoreLimit)}
                </Text>
                {canLoadMoreBookingsInRange(rangeMoreLimit) ? (
                  <Button
                    label="Load more bookings"
                    variant="secondary"
                    size="sm"
                    loading={rangeQuery.isFetching}
                    onPress={() =>
                      setRangeLimit({ key: rangePageKey, limit: nextBookingsRangeLimit(activeRangeLimit) })
                    }
                  />
                ) : null}
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              illustration="bookings"
              title="No appointments"
              message={
                status === 'All'
                  ? 'Nothing booked for this period yet.'
                  : `No ${(STATUS_FILTERS.find((o) => o.key === status)?.label ?? status).toLowerCase()} appointments for this period.`
              }
              actionLabel={canCreateBooking ? newBookingActionLabel(terminology, isAppointment) : undefined}
              onAction={canCreateBooking ? openAddMenu : undefined}
            />
          }
          refreshControl={
            <RefreshControl
              refreshing={activeQuery.isRefetching}
              onRefresh={() => void activeQuery.refetch()}
              tintColor={colors.brand}
            />
          }
        />
      )}

      {/* FAB — hidden during selection mode, and when the active linked venue
          does not grant booking creation. Opens the add menu (New booking,
          Walk-in or Block time), matching the Calendar tab. */}
      {!selectionMode && canCreateBooking ? (
        <Fab
          accessibilityLabel={newBookingActionLabel(terminology, isAppointment)}
          onPress={openAddMenu}
        />
      ) : null}

      {/* Add menu — same choice the Calendar tab's FAB offers: a full booking, a
          walk-in ("Start Appointment Now") or blocked time. Blocks are on this
          venue's own calendars, so not while a linked venue is the active one. */}
      <BlockEditSheet target={blockTarget} onClose={() => setBlockTarget(null)} />
      <Sheet visible={addMenuOpen} onClose={closeAddMenu}>
        <Text variant="subheading">Add to calendar</Text>
        <View style={styles.addMenuActions}>
          <Button
            label={newBookingActionLabel(terminology, isAppointment)}
            variant="primary"
            fullWidth
            onPress={() => goToNewBooking()}
          />
          <Button
            label="Walk-in"
            variant="secondary"
            fullWidth
            onPress={() => goToNewBooking('walk-in')}
          />
          {!activeLinkedVenue && blockableCalendars.length > 0 ? (
            <Button
              label="Block time"
              variant="secondary"
              fullWidth
              onPress={() => {
                closeAddMenu();
                setBlockTarget({ mode: 'create', practitionerId: null, date: null, startTime: null });
              }}
            />
          ) : null}
          <Button label="Cancel" variant="ghost" fullWidth onPress={closeAddMenu} />
        </View>
      </Sheet>

      {acceptUnpaidGuard.sheet}

      <BookingDetailSheet
        bookingId={(split ? null : openBookingId) ?? linkedDetail?.booking.id ?? null}
        onClose={() => {
          setOpenBookingId(null);
          setLinkedDetail(null);
        }}
        fallbackServiceName={
          openBookingId ? openServiceName : linkedDetail?.booking.serviceName ?? null
        }
        fallbackPractitionerName={
          openBookingId ? openCalendarName : linkedDetail?.linked.practitionerName ?? null
        }
        linked={openBookingId ? null : linkedDetail?.linked ?? null}
      />

      {/* A time-only link's busy block; a full-details link's booking opens
          the full panel above (same routing as the Calendar tab). */}
      <LinkedBookingDetailSheet
        visible={linkedSheet !== null}
        venue={linkedSheet?.venue ?? null}
        booking={linkedSheet?.booking ?? null}
        inCollective={Boolean(linkedSheet) && !showsLinkedPill(linkedSheet?.venue.venueId, staffCollective?.member_venue_ids)}
        onClose={() => setLinkedSheet(null)}
        onSaved={() => void linkedQuery.refetch()}
      />

      {/* Bulk action tray */}
      <BookingBulkBar
        selected={selectedRows}
        allSelected={allSelected}
        onToggleSelectAll={toggleSelectAll}
        onClear={clearSelection}
        onMessageSelected={handleMessageSelected}
        onHeightChange={setBulkBarClearance}
        countOverride={activeCardSelectAll?.count}
        cardActions={{
          canConfirmWithoutCard: activeCardSelectAll
            ? activeCardSelectAll.state === 'waiting'
            : cardAbilities.canConfirmWithoutCard,
          canSendCardRequests: activeCardSelectAll ? true : cardAbilities.canSendCardRequests,
          onConfirmWithoutCard: () => startCardBulk('confirm_without_card'),
          onSendCardRequests: () => startCardBulk('send_card_requests'),
          selectAll:
            cardSelectAllAllowed &&
            isCardBulkState(cardFilter) &&
            !activeCardSelectAll &&
            selectAllCardTotal > selectedRows.length
              ? {
                  count: selectAllCardTotal,
                  onPress: () => {
                    setSelectedIds(new Set(ownFilteredRows.map((b) => b.id)));
                    setCardSelectAll({ state: cardFilter, count: selectAllCardTotal });
                  },
                }
              : null,
        }}
      />

      {/* Bulk message compose sheet.
          Keyed on the selection so a new one starts with an EMPTY composer. The
          component stays mounted when closed (only the Modal's children unmount,
          one level down), so its draft survived otherwise — reopening for a
          different set of guests pre-filled the last message with Send already
          enabled, one tap from sending "Running 15 min late" to the wrong five
          clients. */}
      <BulkMessageSheet
        key={bulkMessageBookings.map((b) => b.id).join(',')}
        bookings={bulkMessageBookings}
        onClose={() => setBulkMessageBookings([])}
      />

      {/* Sort sheet */}
      <BookingSortSheet
        visible={sortSheetOpen}
        onClose={() => setSortSheetOpen(false)}
        sortKey={sortKey}
        sortDir={sortDir}
        onChangeSortKey={setSortKey}
        onToggleSortDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
      />

      {/* Unified filter sheet — calendars / status / staff / type / time / service / compliance */}
      <BookingFilterSheet
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        linkedVenues={linkedVenues}
        venueOwnSelected={venueSel.own}
        selectedLinkedVenueIds={venueSel.linked}
        onSelectAllVenues={selectAllVenues}
        onToggleOwnVenue={toggleOwnVenue}
        onToggleLinkedVenue={toggleLinkedVenue}
        statusOptions={statusOptions}
        status={status}
        onChangeStatus={setStatus}
        practitioners={staffFilterAvailable ? practitioners : []}
        practitionerFilter={practitionerFilter}
        onChangePractitioner={setPractitionerFilter}
        typeOptions={typeOptions}
        typeFilter={modelFilter}
        onChangeType={(key) => setModelFilter(key as ModelFilterKey | null)}
        showTimeOfDay={scope === 'day'}
        timeWindows={TIME_WINDOWS}
        dayHourRange={dayHourRange}
        onChangeDayHourRange={setDayHourRange}
        showService={isAppointment}
        venueId={venueId}
        serviceFilter={serviceFilter}
        onChangeService={setServiceFilter}
        collectiveChoices={collectiveChoices}
        collectiveFilter={collectiveFilter}
        onChangeCollective={setCollectiveFilter}
        showCompliance={complianceEnabled && complianceNeedsCount > 0}
        complianceNeedsCount={complianceNeedsCount}
        needsComplianceOnly={needsComplianceOnly}
        onToggleCompliance={setNeedsComplianceOnly}
        anyFilterActive={sheetFiltersActive}
        onReset={resetSheetFilters}
        cardOptions={showCardFilter ? cardOptions : []}
        cardFilter={cardFilter}
        onChangeCard={(key) => {
          setCardFilter(key);
          setCardSelectAll(null);
        }}
      />

      {/* Custom date-range sheet */}
      <BookingDateRangeSheet
        visible={rangeSheetOpen}
        onClose={() => setRangeSheetOpen(false)}
        // Opens on the shared day, so a range starts where the list already is.
        from={anchor}
        to={customSpan === null ? anchor : range.to}
        today={today}
        onApply={(r) => {
          // "From" becomes the shared day (the Calendar follows); the range keeps its length.
          setAnchor(r.from);
          setCustomSpan(daysBetweenDateStrs(r.from, r.to));
          setScope('custom');
        }}
      />

      {/* Jump to any day, as the Calendar tab's date does. */}
      <MonthPickerSheet
        visible={datePickerOpen}
        anchor={anchor}
        today={today}
        counts={NO_DAY_COUNTS}
        onSelectDay={(date) => {
          hapticSelect();
          setAnchor(date);
          setDatePickerOpen(false);
        }}
        onClose={() => setDatePickerOpen(false)}
      />
      </ErrorBoundary>
      </BookingsSplitView>
    </Screen>
  );
}

/** The list has no per-day counts for the date picker's badges. */
const NO_DAY_COUNTS: Record<string, number> = {};

function ItemSeparator() {
  return <View style={styles.separator} />;
}

/** Compact Total / Confirmed / Completed / No-shows tiles below the toolbar. */
function BookingSummaryStats({ summary }: { summary: BookingSummary }) {
  const { colors } = useTheme();
  const tiles: { key: string; label: string; value: number; tint?: string }[] = [
    { key: 'total', label: 'Total', value: summary.total },
    { key: 'confirmed', label: 'Confirmed', value: summary.confirmed, tint: colors.success },
    { key: 'completed', label: 'Completed', value: summary.completed },
    { key: 'noShows', label: 'No-shows', value: summary.noShows, tint: summary.noShows > 0 ? colors.danger : undefined },
  ];
  return (
    <View
      style={[styles.summaryRow, { borderBottomColor: colors.border }]}
      accessibilityLabel={`${summary.total} total, ${summary.confirmed} confirmed, ${summary.completed} completed, ${summary.noShows} no-shows`}>
      {tiles.map((tile) => (
        <View
          key={tile.key}
          style={[styles.summaryTile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text variant="subheading" style={{ color: tile.tint ?? colors.text }}>
            {tile.value}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {tile.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function NavButton({ dir, onPress }: { dir: 'left' | 'right'; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <IconButton
      icon={
        dir === 'left'
          ? { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }
          : { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }
      }
      accessibilityLabel={dir === 'left' ? 'Previous' : 'Next'}
      tint={colors.text}
      iconSize={22}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  toolbar: {
    padding: spacing.base,
    paddingBottom: spacing.md,
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  addMenuActions: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  dateNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  dateLabel: {
    flex: 1,
    alignItems: 'center',
  },
  dateLabelInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  todayPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  toolbarIcons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  activeFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  summaryTile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  listContent: {
    padding: spacing.base,
    paddingBottom: spacing['3xl'] + spacing.xl,
    flexGrow: 1,
  },
  sectionHeader: {
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  separator: {
    height: spacing.sm,
  },
  rangeMore: {
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  skeletonMain: {
    flex: 1,
    gap: spacing.sm,
  },
  channelRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
