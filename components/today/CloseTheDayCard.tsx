import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { saleHref, useOpenCheckout } from '@/components/pos/useOpenCheckout';
import { CloseTheDayVoidSale } from '@/components/today/CloseTheDayVoidSale';
import { Button } from '@/components/ui/Button';
import { SectionCard } from '@/components/ui/SectionCard';
import { Text } from '@/components/ui/Text';
import {
  closeDayVisitKey,
  shouldShowCloseTheDay,
  type CloseDayStaleSale,
  type CloseDayVisit,
} from '@/lib/close-the-day/close-the-day';
import { calendarDateInTimeZone, formatShortDay } from '@/lib/dates/venue-dates';
import { formatPence } from '@/lib/format';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { useIsOffline } from '@/lib/network/useIsOffline';
import { canPos } from '@/lib/pos/pos-enabled';
import { usePosBootstrap, usePosEnabled } from '@/lib/queries/usePos';
import { MarkCompleteError, useCloseTheDay, useCloseTheDayActions } from '@/lib/queries/useCloseTheDay';
import { CONFIRM_ARM_MS } from '@/lib/ui/confirm-arm';
import { useToast } from '@/providers/ToastProvider';
import { useVenueContext } from '@/providers/VenueProvider';
import { minTouchTarget, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** How many rows each list shows before "Show all". */
export const CLOSE_DAY_SHOWN = 5;

/** Every user-facing word of the card, in one place. */
export const CLOSE_DAY_COPY = {
  title: 'Close the day',
  lead: 'These appointments have finished but are not settled yet. Choose what happened for each one.',
  earlier: 'Earlier this week',
  sales: 'Open sales from earlier days',
  salesLead: 'Finish each sale, or void it if it was started by mistake.',
  checkout: 'Check out',
  complete: 'Mark complete',
  noShow: 'No-show',
  confirm: 'Tap to confirm',
  finish: 'Finish',
  void: 'Void',
  walkIn: 'Walk-in',
  completeFailed: 'We could not mark this visit complete. Please try again.',
  completePartly: 'Part of this visit was updated, but not all of it. Open the booking to finish it.',
  noShowFailed: 'We could not record the no-show. Please try again.',
  saleCannotVoid: 'This sale has a payment on it, so it cannot be voided here. Open it to finish it.',
} as const;

function visitLabel(visit: CloseDayVisit): string {
  return visit.client_name || 'this client';
}

/** "10:00–11:00", or "Mon 30 Nov, 10:00–11:00" for an earlier day. */
function whenLabel(visit: CloseDayVisit, withDate: boolean): string {
  const range = visit.end_time ? `${visit.start_time}–${visit.end_time}` : visit.start_time;
  return withDate && visit.date ? `${formatShortDay(visit.date)}, ${range}` : range;
}

function saleTitle(sale: CloseDayStaleSale): string {
  return sale.sale_number != null ? `Sale ${sale.sale_number}` : 'Sale';
}

type RowState = { busy: 'complete' | 'noShow' | null; armed: boolean; error: string | null };

/**
 * From 150% text the three outcomes stack, one per line, in the same order: side by side they were
 * so narrow that words broke ("Ch eck", "No-s how"; found on a phone at 200%, 3 Dec 2026).
 */
function useStackedActions(): boolean {
  return useWindowDimensions().fontScale >= 1.5;
}

function VisitRow({
  visit,
  withDate,
  first,
  opening,
  onCheckout,
  markComplete,
  markNoShow,
}: {
  visit: CloseDayVisit;
  withDate: boolean;
  first: boolean;
  opening: boolean;
  onCheckout: (visit: CloseDayVisit) => void;
  markComplete: (visit: CloseDayVisit) => Promise<{ ok: true } | { ok: false; message: string }>;
  markNoShow: (visit: CloseDayVisit) => Promise<{ ok: true } | { ok: false; message: string }>;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const [state, setState] = useState<RowState>({ busy: null, armed: false, error: null });
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (armTimer.current) clearTimeout(armTimer.current);
  }, []);

  const who = visitLabel(visit);
  const when = whenLabel(visit, withDate);
  const detail = [visit.services.join(', '), visit.staff.join(', ')].filter(Boolean).join(' · ');
  const owed = visit.owed_pence != null && visit.owed_pence > 0 ? formatPence(visit.owed_pence, visit.currency) : null;
  const busy = state.busy !== null;
  const offline = useIsOffline();
  const stacked = useStackedActions();

  async function complete() {
    setState({ busy: 'complete', armed: false, error: null });
    const result = await markComplete(visit);
    // A settled row leaves the list (and this component with it).
    if (!result.ok) setState({ busy: null, armed: false, error: result.message });
  }

  /** As the booking sheet's No-Show: the first tap asks "Tap to confirm", the second records it. */
  async function noShow() {
    if (!state.armed) {
      hapticWarning();
      setState((s) => ({ ...s, armed: true, error: null }));
      if (armTimer.current) clearTimeout(armTimer.current);
      armTimer.current = setTimeout(() => setState((s) => ({ ...s, armed: false })), CONFIRM_ARM_MS);
      return;
    }
    if (armTimer.current) clearTimeout(armTimer.current);
    setState({ busy: 'noShow', armed: false, error: null });
    const result = await markNoShow(visit);
    if (!result.ok) setState({ busy: null, armed: false, error: result.message });
  }

  return (
    <View
      testID={`close-day-visit-${visit.booking_id}`}
      style={[styles.row, first ? null : { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${who}, ${when}${detail ? `, ${detail}` : ''}${owed ? `, ${owed} to pay` : ''}`}
        accessibilityHint="Opens the booking"
        onPress={() => router.push(`/booking/${visit.booking_id}` as Href)}
        style={({ pressed }) => [styles.rowHead, pressed ? { opacity: 0.6 } : null]}>
        <View style={styles.rowText}>
          <Text variant="caption" tone="secondary" style={styles.tabular}>
            {when}
          </Text>
          <Text variant="bodySmall" style={styles.name}>
            {who}
          </Text>
          {detail ? (
            <Text variant="caption" tone="muted">
              {detail}
            </Text>
          ) : null}
        </View>
        {owed ? (
          <Text variant="bodySmall" style={styles.amount}>
            {`${owed} to pay`}
          </Text>
        ) : null}
      </Pressable>

      {/* Three outcomes of equal weight, always in this order. Nothing is pre-selected or
          suggested (owner decision 7): staff choose what happened. */}
      <View style={[styles.actions, stacked && styles.actionsStacked]}>
        {visit.checkout_available ? (
          <Button
            label={CLOSE_DAY_COPY.checkout}
            variant="secondary"
            size="sm"
            style={[styles.action, stacked && styles.actionStacked]}
            loading={opening}
            // Offline (AP-7): a sale cannot be opened, and a held tap would open one later.
            disabled={busy || offline}
            accessibilityLabel={`${CLOSE_DAY_COPY.checkout}, ${who}, ${when}`}
            onPress={() => onCheckout(visit)}
          />
        ) : null}
        <Button
          label={CLOSE_DAY_COPY.complete}
          variant="secondary"
          size="sm"
          style={[styles.action, stacked && styles.actionStacked]}
          loading={state.busy === 'complete'}
          disabled={busy || opening}
          accessibilityLabel={`${CLOSE_DAY_COPY.complete}, ${who}, ${when}`}
          onPress={() => void complete()}
        />
        <Button
          label={state.armed ? CLOSE_DAY_COPY.confirm : CLOSE_DAY_COPY.noShow}
          variant="secondary"
          size="sm"
          style={[styles.action, stacked && styles.actionStacked]}
          loading={state.busy === 'noShow'}
          disabled={busy || opening}
          accessibilityLabel={
            state.armed
              ? `${CLOSE_DAY_COPY.confirm}: no-show for ${who}`
              : `${CLOSE_DAY_COPY.noShow}, ${who}, ${when}`
          }
          onPress={() => void noShow()}
        />
      </View>
      {state.error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite" testID="close-day-row-error">
          {state.error}
        </Text>
      ) : null}
    </View>
  );
}

function SaleRow({
  sale,
  first,
  canVoid,
  timeZone,
  onFinish,
  onVoid,
}: {
  sale: CloseDayStaleSale;
  first: boolean;
  canVoid: boolean;
  timeZone: string;
  onFinish: (sale: CloseDayStaleSale) => void;
  onVoid: (sale: CloseDayStaleSale) => void;
}) {
  const { colors } = useTheme();
  const opened = Number.isNaN(Date.parse(sale.opened_at))
    ? null
    : formatShortDay(calendarDateInTimeZone(new Date(sale.opened_at), timeZone));
  const title = `${saleTitle(sale)} · ${sale.client_name ?? CLOSE_DAY_COPY.walkIn}`;
  const toPay = sale.to_pay_pence > 0 ? `${formatPence(sale.to_pay_pence, sale.currency)} to pay` : null;
  const meta = [opened ? `Opened ${opened}` : null, toPay].filter(Boolean).join(' · ');
  const stacked = useStackedActions();
  return (
    <View
      testID={`close-day-sale-${sale.sale_id}`}
      style={[styles.row, first ? null : { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
      <Text variant="bodySmall" style={styles.name}>
        {title}
      </Text>
      {meta ? (
        <Text variant="caption" tone="muted">
          {meta}
        </Text>
      ) : null}
      <View style={[styles.actions, stacked && styles.actionsStacked]}>
        <Button
          label={CLOSE_DAY_COPY.finish}
          variant="secondary"
          size="sm"
          style={[styles.action, stacked && styles.actionStacked]}
          accessibilityLabel={`${CLOSE_DAY_COPY.finish} ${title}`}
          onPress={() => onFinish(sale)}
        />
        {canVoid ? (
          <Button
            label={CLOSE_DAY_COPY.void}
            variant="secondary"
            size="sm"
            style={[styles.action, stacked && styles.actionStacked]}
            accessibilityLabel={`${CLOSE_DAY_COPY.void} ${title}`}
            onPress={() => onVoid(sale)}
          />
        ) : null}
      </View>
    </View>
  );
}

function SectionHeading({ children }: { children: string }) {
  return (
    <Text variant="label" accessibilityRole="header" style={styles.sectionHeading}>
      {children}
    </Text>
  );
}

function ShowAll({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <View style={styles.showAll}>
      <Button label={`Show all ${count}`} variant="ghost" size="sm" onPress={onPress} />
    </View>
  );
}

/**
 * Close the day on Today (web functionality and UX review 2026-12-02, DD-13 and DD-14, Phase 1):
 * once the day's last appointment has ended, every visit of the day that is not settled, then
 * those from earlier in the week, each with Check out, Mark complete and No-show; and open sales
 * from earlier days with Finish and Void. Staff choose every outcome; nothing changes a visit on
 * its own (owner decision 6) and nothing is suggested (owner decision 7).
 *
 * Hidden when nothing waits, and when the list cannot be read (a web deploy older than the route
 * answers 404, which the hook reads as nothing to show).
 */
export function CloseTheDayCard() {
  const router = useRouter();
  const toast = useToast();
  const { venue } = useVenueContext();
  const timeZone = venue?.timezone?.trim() || 'Europe/London';
  const query = useCloseTheDay();
  const { refetch } = query;
  const { markComplete, markNoShow, saleVoided } = useCloseTheDayActions();
  const { open: openCheckout, openingKey } = useOpenCheckout();
  const posEnabled = usePosEnabled();
  const boot = usePosBootstrap({ enabled: posEnabled });
  const canVoid = canPos(boot.data, 'void_open_sale');
  const [showAllToday, setShowAllToday] = useState(false);
  const [showAllEarlier, setShowAllEarlier] = useState(false);
  const [voidSaleId, setVoidSaleId] = useState<string | null>(null);

  // Read again each time Today comes back into view (after a checkout, say), not on first mount,
  // which the query's own fetch covers.
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnce.current) {
        focusedOnce.current = true;
        return;
      }
      void refetch();
    }, [refetch]),
  );

  const runComplete = useCallback(
    async (visit: CloseDayVisit) => {
      try {
        await markComplete(visit);
        hapticSuccess();
        toast.success(`Visit marked complete for ${visitLabel(visit)}.`);
        return { ok: true } as const;
      } catch (error) {
        hapticWarning();
        const partly = error instanceof MarkCompleteError && error.partly;
        return { ok: false, message: partly ? CLOSE_DAY_COPY.completePartly : CLOSE_DAY_COPY.completeFailed } as const;
      }
    },
    [markComplete, toast],
  );

  const runNoShow = useCallback(
    async (visit: CloseDayVisit) => {
      try {
        await markNoShow(visit);
        hapticWarning();
        toast.success(`No-show recorded for ${visitLabel(visit)}.`);
        return { ok: true } as const;
      } catch {
        hapticWarning();
        return { ok: false, message: CLOSE_DAY_COPY.noShowFailed } as const;
      }
    },
    [markNoShow, toast],
  );

  const onCheckout = useCallback(
    (visit: CloseDayVisit) => void openCheckout({ bookingId: visit.booking_id }),
    [openCheckout],
  );

  const onVoidUnavailable = useCallback(() => {
    const saleId = voidSaleId;
    setVoidSaleId(null);
    toast.info(CLOSE_DAY_COPY.saleCannotVoid);
    if (saleId) router.push(saleHref(saleId));
  }, [voidSaleId, toast, router]);

  const data = query.data;
  if (query.isError || !data || !shouldShowCloseTheDay(data)) return null;

  const today = data.day_over ? data.visits : [];
  const earlier = data.earlier_visits;
  const sales = data.stale_open_sales;
  const todayRows = showAllToday ? today : today.slice(0, CLOSE_DAY_SHOWN);
  const earlierRows = showAllEarlier ? earlier : earlier.slice(0, CLOSE_DAY_SHOWN);

  const visitRow = (visit: CloseDayVisit, i: number, withDate: boolean) => (
    <VisitRow
      key={closeDayVisitKey(visit)}
      visit={visit}
      withDate={withDate}
      first={i === 0}
      opening={openingKey === visit.booking_id}
      onCheckout={onCheckout}
      markComplete={runComplete}
      markNoShow={runNoShow}
    />
  );

  return (
    <View testID="close-the-day-card">
      <SectionCard elevated>
        <SectionCard.Header
          title={CLOSE_DAY_COPY.title}
          description={today.length > 0 || earlier.length > 0 ? CLOSE_DAY_COPY.lead : undefined}
        />
        <SectionCard.Body style={styles.body}>
          {todayRows.map((visit, i) => visitRow(visit, i, false))}
          {!showAllToday && today.length > CLOSE_DAY_SHOWN ? (
            <ShowAll count={today.length} onPress={() => setShowAllToday(true)} />
          ) : null}

          {earlier.length > 0 ? (
            <View style={styles.section}>
              <SectionHeading>{CLOSE_DAY_COPY.earlier}</SectionHeading>
              {earlierRows.map((visit, i) => visitRow(visit, i, true))}
              {!showAllEarlier && earlier.length > CLOSE_DAY_SHOWN ? (
                <ShowAll count={earlier.length} onPress={() => setShowAllEarlier(true)} />
              ) : null}
            </View>
          ) : null}

          {sales.length > 0 ? (
            <View style={styles.section}>
              <SectionHeading>{CLOSE_DAY_COPY.sales}</SectionHeading>
              <Text variant="caption" tone="secondary">
                {CLOSE_DAY_COPY.salesLead}
              </Text>
              {sales.map((sale, i) => (
                <SaleRow
                  key={sale.sale_id}
                  sale={sale}
                  first={i === 0}
                  canVoid={canVoid}
                  timeZone={timeZone}
                  onFinish={(s) => router.push(saleHref(s.sale_id))}
                  onVoid={(s) => setVoidSaleId(s.sale_id)}
                />
              ))}
            </View>
          ) : null}
        </SectionCard.Body>
      </SectionCard>

      {voidSaleId ? (
        <CloseTheDayVoidSale
          saleId={voidSaleId}
          onUnavailable={onVoidUnavailable}
          onClose={() => setVoidSaleId(null)}
          onVoided={() => {
            const sale = sales.find((s) => s.sale_id === voidSaleId);
            setVoidSaleId(null);
            saleVoided(voidSaleId);
            hapticSuccess();
            toast.success(`${sale ? saleTitle(sale) : 'Sale'} voided.`);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingVertical: spacing.xs, gap: spacing.xs },
  section: { gap: spacing.xs, paddingTop: spacing.sm },
  sectionHeading: { paddingTop: spacing.xs },
  row: { gap: spacing.xs, paddingVertical: spacing.sm },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: minTouchTarget,
  },
  rowText: { flex: 1, minWidth: 0, gap: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  name: { fontWeight: '600' },
  amount: { flexShrink: 0, fontWeight: '600', fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.xxs },
  actionsStacked: { flexDirection: 'column', flexWrap: 'nowrap' },
  actionStacked: { flexBasis: 'auto', flexGrow: 0, width: '100%' },
  // Equal weight: every outcome the same width, height and look.
  action: { flexGrow: 1, flexBasis: 0, minWidth: 96, minHeight: minTouchTarget },
  showAll: { alignItems: 'flex-end' },
});
