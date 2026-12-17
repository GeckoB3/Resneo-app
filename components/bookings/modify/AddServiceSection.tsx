/**
 * "Add a service" in Modify (web AddServicePanel parity; Docs/add-service-to-appointment-plan.md).
 *
 * Adds another service to this appointment or visit and saves straight away, on its own: at this
 * business (a single appointment becomes a visit), or in a live collective at another business at
 * the same address. Every choice is checked first with a dry run, so a clash, a break or "the client
 * in two places" shows before anything is saved. "Tell the client" starts off when the client is
 * already in (A2). Kept out of ModifyBookingSheet.tsx, which is at its size limit.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { minutesToTime, timeToMinutes } from '@/components/calendar/grid-layout';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { TimePickerField } from '@/components/ui/TimePickerField';
import { ApiError } from '@/lib/api/client';
import { formatPence } from '@/lib/format';
import {
  useAddServiceContext,
  useAddServiceMutations,
  type AddServiceOverlap,
  type OwnAddServiceBody,
  type PartnerAddServiceBody,
} from '@/lib/queries/useAddService';
import { useTheme } from '@/theme/useTheme';
import { spacing } from '@/theme/index';

export interface AddServiceOwnService {
  id: string;
  name: string;
  duration_minutes: number;
  price_pence?: number | null;
  variants?: { id: string; name: string; duration_minutes: number }[];
}

type Props = {
  bookingId: string;
  /** 'single': this business's services and other businesses'; 'visit': other businesses' only. */
  mode: 'single' | 'visit';
  ownServices: readonly AddServiceOwnService[];
  /** Which people at this business offer each service. */
  offeredBy: ReadonlyMap<string, ReadonlySet<string>>;
  practitioners: readonly { id: string; name: string }[];
  currency?: string | null;
  /** Saved: Modify closes and the booking is read again. */
  onAdded: (message: string) => void;
};

interface Check {
  ok: boolean;
  text: string;
  note: string | null;
  overlaps: AddServiceOverlap[];
}

const OWN = 'own';

function overlapsOf(err: unknown): AddServiceOverlap[] {
  const body = err instanceof ApiError ? (err.body as { visit_overlaps?: AddServiceOverlap[] } | undefined) : undefined;
  return Array.isArray(body?.visit_overlaps) ? body!.visit_overlaps! : [];
}

function messageOf(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const body = err.body as { message?: string; error?: string } | undefined;
    return body?.message ?? body?.error ?? err.message ?? fallback;
  }
  return fallback;
}

export function AddServiceSection({ bookingId, mode, ownServices, offeredBy, practitioners, currency, onAdded }: Props) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const ctxQuery = useAddServiceContext(bookingId, open);
  const ctx = ctxQuery.data ?? null;
  const { own, partner: partnerAdd, notify: notifyCall } = useAddServiceMutations(bookingId);

  const [chosenSection, setSection] = useState<string>(mode === 'single' ? OWN : '');
  const [serviceKey, setServiceKey] = useState<string>('');
  const [calendarId, setCalendarId] = useState('');
  const [variantId, setVariantId] = useState<string | null>(null);
  const [chosenStart, setStartMinutes] = useState<number | null>(null);
  const [chosenNotify, setNotify] = useState<boolean | null>(null);
  const [keepOverlap, setKeepOverlap] = useState(false);
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const seq = useRef(0);

  // Until staff choose: the visit's first other business, the suggested start, and "tell the
  // client" off when the client is already in (A2).
  const section = chosenSection || (mode === 'visit' ? ctx?.venues[0]?.venue_id ?? '' : '');
  const startMinutes = chosenStart ?? (ctx?.suggested_start ? timeToMinutes(ctx.suggested_start) : null);
  const notify = chosenNotify ?? !(ctx?.client_arrived ?? false);

  const lastRow = ctx?.part.at(-1) ?? null;
  const isOwn = section === OWN;
  const ownService = isOwn ? ownServices.find((s) => s.id === serviceKey) ?? null : null;
  const partnerVenue = !isOwn ? ctx?.venues.find((v) => v.venue_id === section) ?? null : null;
  const partnerService = partnerVenue?.services.find((s) => s.offering_id === serviceKey) ?? null;
  const people = ((): { id: string; name: string }[] => {
    if (isOwn) {
      if (!ownService) return [];
      const offers = offeredBy.get(ownService.id);
      return practitioners.filter((p) => offers?.has(p.id)).map((p) => ({ id: p.id, name: p.name }));
    }
    return (partnerService?.calendars ?? []).map((c) => ({ id: c.calendar_id, name: c.name }));
  })();
  const partnerCalendar = partnerService?.calendars.find((c) => c.calendar_id === calendarId) ?? null;
  const variants = isOwn ? ownService?.variants ?? [] : partnerCalendar?.variants ?? [];
  // The same person as every service of the visit: the new one simply follows the last.
  const followsLast = isOwn && lastRow != null && (ctx?.part ?? []).every((r) => r.calendar_id === calendarId);

  // A new service picks its first person (the visit's own person when they offer it).
  const chooseService = (key: string) => {
    setServiceKey(key);
    const offers = isOwn
      ? practitioners.filter((p) => offeredBy.get(key)?.has(p.id)).map((p) => p.id)
      : (partnerVenue?.services.find((x) => x.offering_id === key)?.calendars ?? []).map((c) => c.calendar_id);
    setCalendarId(isOwn && lastRow && offers.includes(lastRow.calendar_id) ? lastRow.calendar_id : offers[0] ?? '');
    setVariantId(null);
    setKeepOverlap(false);
  };

  const date = lastRow?.booking_date ?? ctx?.part[0]?.booking_date ?? '';
  const time = startMinutes != null ? minutesToTime(startMinutes) : '';
  const ownBody = (dryRun: boolean): OwnAddServiceBody | null => {
    if (!ctx || !ownService) return null;
    return {
      services: [
        ...ctx.part.map((r) => ({ booking_id: r.id, service_id: r.service_id, service_variant_id: r.service_variant_id, calendar_id: r.calendar_id })),
        {
          service_id: ownService.id,
          service_variant_id: variantId,
          calendar_id: calendarId,
          ...(followsLast ? {} : { booking_date: date, booking_time: time }),
        },
      ],
      known_booking_ids: ctx.part.map((r) => r.id),
      expected_versions: Object.fromEntries(ctx.part.map((r) => [r.id, r.updated_at])),
      allow_outside_hours: true,
      dry_run: dryRun,
      acknowledge_visit_overlap: keepOverlap,
      skip_booking_modification_guest_notification: true,
    };
  };
  const partnerBody = (dryRun: boolean): PartnerAddServiceBody | null => {
    if (!ctx || !partnerService) return null;
    return {
      offering_id: partnerService.offering_id,
      calendar_id: calendarId,
      service_variant_id: variantId,
      booking_date: date,
      booking_time: time,
      expected_updated_at: ctx.booking_updated_at || null,
      allow_outside_hours: true,
      acknowledge_visit_overlap: keepOverlap,
      dry_run: dryRun,
      notify_client: notify,
    };
  };
  const ready = Boolean(ctx && calendarId && (isOwn ? ownService : partnerService) && (followsLast || time));

  // Check the choice with a dry run as it settles.
  useEffect(() => {
    if (!ready) return;
    const mine = ++seq.current;
    const timer = setTimeout(() => {
      setChecking(true);
      const run = isOwn ? own.mutateAsync(ownBody(true)!) : partnerAdd.mutateAsync(partnerBody(true)!);
      run
        .then((answer) => {
          if (mine !== seq.current) return;
          if (isOwn) {
            const a = answer as { outside_hours?: boolean; visit_overlaps?: AddServiceOverlap[]; services?: { kind: string; name: string; booking_time: string; booking_end_time: string }[] };
            const line = a.services?.find((s) => s.kind === 'add');
            const who = people.find((p) => p.id === calendarId)?.name;
            setCheck({
              ok: true,
              text: line ? `${line.name}, ${line.booking_time.slice(0, 5)} to ${line.booking_end_time.slice(0, 5)}${who ? ` with ${who}` : ''}` : 'Ready to add.',
              note: a.outside_hours ? 'This is outside working hours.' : null,
              overlaps: a.visit_overlaps ?? [],
            });
          } else {
            const a = answer as { service_name: string; start_time: string; end_time: string; calendar_name: string; outside_hours: boolean; visit_overlaps: AddServiceOverlap[] };
            setCheck({
              ok: true,
              text: `${a.service_name}, ${a.start_time} to ${a.end_time} with ${a.calendar_name} (${partnerVenue?.venue_label ?? ''})`,
              note: a.outside_hours ? 'This is outside working hours.' : null,
              overlaps: a.visit_overlaps ?? [],
            });
          }
        })
        .catch((err: unknown) => {
          if (mine !== seq.current) return;
          setCheck({ ok: false, text: messageOf(err, 'That service cannot be added there.'), note: null, overlaps: overlapsOf(err) });
        })
        .finally(() => {
          if (mine === seq.current) setChecking(false);
        });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the bodies capture the choice
  }, [ready, isOwn, serviceKey, calendarId, variantId, time]);

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      let told = false;
      if (isOwn) {
        await own.mutateAsync(ownBody(false)!);
        if (notify) told = await notifyCall.mutateAsync().then(() => true, () => false);
      } else {
        const answer = await partnerAdd.mutateAsync(partnerBody(false)!);
        told = answer.guest_notified;
      }
      onAdded(told ? 'Service added. The client has been told.' : 'Service added.');
    } catch (err) {
      setSaveError(messageOf(err, 'The service could not be added.'));
      const overlaps = overlapsOf(err);
      if (overlaps.length > 0) setCheck((c) => (c ? { ...c, overlaps } : c));
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <Button
        label={mode === 'single' ? 'Add a service' : 'Add a service at another business'}
        variant="secondary"
        onPress={() => setOpen(true)}
        accessibilityLabel={mode === 'single' ? 'Add a service' : 'Add a service at another business'}
      />
    );
  }
  const updateNeeded = ctxQuery.error instanceof ApiError && (ctxQuery.error.status === 404 || ctxQuery.error.status === 405);
  const sections = [
    ...(mode === 'single' ? [{ id: OWN, label: (ctx?.venues.length ?? 0) > 0 ? 'This business' : 'Services' }] : []),
    ...(ctx?.venues ?? []).map((v) => ({ id: v.venue_id, label: v.venue_label })),
  ];
  const serviceChoices = isOwn
    ? ownServices
        .filter((s) => (offeredBy.get(s.id)?.size ?? 0) > 0)
        .map((s) => ({ key: s.id, label: `${s.name} (${s.duration_minutes} min)` }))
    : (partnerVenue?.services ?? []).map((s) => {
        const first = s.calendars[0];
        const price = first ? formatPence(first.price_pence, currency) : null;
        return { key: s.offering_id, label: `${s.name}${first ? ` (${first.duration_minutes} min${price ? `, ${price}` : ''})` : ''}` };
      });

  return (
    <View style={[local.box, { borderColor: colors.border }]} testID="add-service-section">
      <View style={local.row}>
        <Text variant="label" style={local.grow}>
          {mode === 'single' ? 'Add a service' : 'Add a service at another business'}
        </Text>
        <Button label="Close" variant="ghost" onPress={() => setOpen(false)} accessibilityLabel="Close adding a service" />
      </View>
      {ctxQuery.isLoading ? <Text variant="caption" tone="muted">Loading services…</Text> : null}
      {updateNeeded ? <Text variant="caption" tone="danger">Adding a service needs the latest ResNeo. Try again after the next update.</Text> : null}
      {ctxQuery.error && !updateNeeded ? <Text variant="caption" tone="danger">{messageOf(ctxQuery.error, 'Could not load the services to add.')}</Text> : null}
      {ctx && mode === 'visit' && ctx.venues.length === 0 ? (
        <Text variant="caption" tone="muted">No other business in your collective can add a service to this visit.</Text>
      ) : null}
      {ctx && sections.length > 0 ? (
        <>
          {sections.length > 1 ? (
            <View style={local.chips}>
              {sections.map((s) => (
                <Chip
                  key={s.id}
                  label={s.label}
                  selected={section === s.id}
                  onPress={() => {
                    setSection(s.id);
                    setServiceKey('');
                  }}
                />
              ))}
            </View>
          ) : null}
          <Text variant="caption" tone="secondary">Service</Text>
          <View style={local.chips}>
            {serviceChoices.map((c) => (
              <Chip key={c.key} label={c.label} selected={serviceKey === c.key} onPress={() => chooseService(c.key)} />
            ))}
          </View>
          {serviceKey ? (
            <>
              <Text variant="caption" tone="secondary">With</Text>
              <View style={local.chips}>
                {people.length === 0 ? <Text variant="caption" tone="muted">Nobody offers this service</Text> : null}
                {people.map((p) => (
                  <Chip key={p.id} label={p.name} selected={calendarId === p.id} onPress={() => setCalendarId(p.id)} />
                ))}
              </View>
              {partnerCalendar?.staff_note ? <Text variant="caption" tone="muted">{partnerCalendar.staff_note}</Text> : null}
              {variants.length > 0 ? (
                <>
                  <Text variant="caption" tone="secondary">Option</Text>
                  <View style={local.chips}>
                    <Chip label="Standard" selected={variantId == null} onPress={() => setVariantId(null)} />
                    {variants.map((v) => (
                      <Chip key={v.id} label={v.name} selected={variantId === v.id} onPress={() => setVariantId(v.id)} />
                    ))}
                  </View>
                </>
              ) : null}
              {followsLast ? (
                <Text variant="caption" tone="muted">It goes straight after the last service with the same person.</Text>
              ) : (
                <View style={local.row}>
                  <Text variant="caption" tone="secondary" style={local.grow}>
                    Start
                  </Text>
                  <TimePickerField value={startMinutes ?? 9 * 60} onChange={setStartMinutes} accessibilityLabel="Start of the added service" />
                </View>
              )}
              {checking ? <Text variant="caption" tone="muted">Checking…</Text> : null}
              {ready && check && !checking ? (
                <Text variant="caption" tone={check.ok ? 'secondary' : 'danger'} testID="add-service-check">
                  {check.text}
                  {check.note ? `\n${check.note}` : ''}
                </Text>
              ) : null}
              {ready && check && check.overlaps.length > 0 ? (
                <View style={local.row}>
                  <Text variant="caption" tone="danger" style={local.grow}>
                    The client would be in two places at once ({check.overlaps.map((o) => `${o.other_name} at ${o.start}`).join('; ')}). Keep it anyway?
                  </Text>
                  <Switch value={keepOverlap} onValueChange={setKeepOverlap} accessibilityLabel="Keep the overlap" />
                </View>
              ) : null}
              <View style={local.row}>
                <Text variant="caption" style={local.grow}>
                  Tell the client about the new service
                </Text>
                <Switch value={notify} onValueChange={setNotify} accessibilityLabel="Tell the client about the new service" />
              </View>
              {saveError ? <Text variant="caption" tone="danger">{saveError}</Text> : null}
              <Button
                label={saving ? 'Adding…' : 'Add service'}
                onPress={() => void save()}
                disabled={!ready || saving || checking || !check?.ok || (check.overlaps.length > 0 && !keepOverlap)}
                accessibilityLabel="Add service"
              />
              <Text variant="caption" tone="muted">This saves straight away, on its own.</Text>
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const local = StyleSheet.create({
  box: { gap: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
