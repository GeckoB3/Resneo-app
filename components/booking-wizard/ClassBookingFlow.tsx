import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  BookingFlowConfirm,
  SelectableRow,
  StepHeading,
} from '@/components/booking-wizard/BookingFlowPrimitives';
import type { GuestDetails } from '@/components/booking-wizard/GuestDetailsStep';
import { GuestDetailsStep } from '@/components/booking-wizard/GuestDetailsStep';
import { BookingWizardHeader } from '@/components/booking-wizard/BookingWizardHeader';
import { useReportBookingForm } from '@/components/booking-wizard/booking-form-shell';
import { MonthDatePicker } from '@/components/booking-wizard/MonthDatePicker';
import { WizardStepIndicator } from '@/components/booking-wizard/WizardStepIndicator';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Stepper } from '@/components/ui/Stepper';
import { Text } from '@/components/ui/Text';
import { ANALYTICS_EVENTS, track } from '@/lib/analytics';
import { ApiError } from '@/lib/api/client';
import {
  formatBookingDate,
  formatBookingTime,
  offeringPriceLabel,
  remainingLabel,
} from '@/lib/booking/booking-format';
import {
  datesWithNoPlacesLeft,
  groupsWithNoPlacesLeft,
  sessionForDirectPick,
  staffCreateOwnerVenueId,
} from '@/lib/booking/offering-availability';
import { formatDurationMinutes } from '@/lib/format';
import { normalizePhone } from '@/lib/phone/normalize';
import { defaultPhoneCountryForVenueCurrency } from '@/lib/phone/e164';
import { useBookingFormVenue } from '@/lib/queries/useBookingFormVenue';
import { useClassOfferings } from '@/lib/queries/useBookableOfferings';
import { calendarDateInTimeZone } from '@/lib/queries/useBookingsList';
import { useGuestDetail } from '@/lib/queries/useGuestDetail';
import { useLinkedVenueContext } from '@/providers/LinkedVenueProvider';
import { spacing } from '@/theme/index';
import type { ClassAvailabilitySlot, ClassOfferingSummary } from '@/types/booking-offerings';

type StepKey = 'class' | 'date' | 'session' | 'guest' | 'confirm';
const STEPS: StepKey[] = ['class', 'date', 'session', 'guest', 'confirm'];
const STEP_LABELS = ['Class', 'Date', 'Session', 'Client', 'Confirm'];
const MAX_SPOTS = 10;

const EMPTY_GUEST: GuestDetails = {
  first_name: '',
  last_name: '',
  phone: '',
  email: '',
  special_requests: undefined,
};

type ClassBookingFlowProps = { onCreated: (bookingId: string) => void };

/** Book a guest onto a scheduled class session (web-parity class flow). */
export function ClassBookingFlow({ onCreated }: ClassBookingFlowProps) {
  const router = useRouter();
  const { venueId, timeZone, currency, isCollective, ownerVenueId: formOwnerVenueId, signedInVenueId } =
    useBookingFormVenue();
  // The phone picker's starting country (web parity: EUR venues → IE, else GB).
  const phoneDefaultCountry = defaultPhoneCountryForVenueCurrency(currency);
  const { ownerVenueId } = useLinkedVenueContext();
  const { guestId: guestIdParam } = useLocalSearchParams<{ guestId?: string }>();
  const prefilledGuestId =
    typeof guestIdParam === 'string' && guestIdParam.length > 0 ? guestIdParam : null;

  const today = calendarDateInTimeZone(new Date(), timeZone);

  // Booking for a live collective reads the staff route, which adds this venue's own
  // classes that are not on the combined page (E-5, web parity).
  const offeringsQuery = useClassOfferings(venueId, {
    from: today,
    staffCollectiveId: isCollective ? formOwnerVenueId : null,
  });
  const prefillGuestQuery = useGuestDetail(prefilledGuestId);

  const [step, setStep] = useState<StepKey>('class');
  const [selectedClass, setSelectedClass] = useState<ClassOfferingSummary | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [monthAnchor, setMonthAnchor] = useState<string>(today);
  const [selectedInstance, setSelectedInstance] = useState<ClassAvailabilitySlot | null>(null);
  const [spots, setSpots] = useState(1);
  const [guest, setGuest] = useState<GuestDetails>(EMPTY_GUEST);
  const [guestPrefilled, setGuestPrefilled] = useState(false);
  const [returningGuest, setReturningGuest] = useState(false);
  // Phone vs walk-in — chosen on the guest step so a walk-in relaxes the phone
  // requirement before contact details (the toggle used to sit on confirm only).
  const [source, setSource] = useState<'phone' | 'walk-in'>('phone');

  // Prefill guest from a ?guestId deep link (book-for-this-contact).
  useEffect(() => {
    if (guestPrefilled || !prefillGuestQuery.data) return;
    const profile = prefillGuestQuery.data.guest;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGuest({
      first_name: profile.first_name ?? '',
      last_name: profile.last_name ?? '',
      phone: profile.phone ?? '',
      email: profile.email ?? '',
      // "Book" from the client's profile joins the booking to that client (sent as guest_id).
      ...(prefilledGuestId ? { guest_id: prefilledGuestId } : {}),
    });
    setGuestPrefilled(true);
    setReturningGuest(true);
  }, [prefillGuestQuery.data, guestPrefilled, prefilledGuestId]);

  const classes = offeringsQuery.data?.classes ?? [];
  const instances = useMemo(() => offeringsQuery.data?.instances ?? [], [offeringsQuery.data]);

  /** Classes whose every upcoming session is full: listed, marked "Full", not bookable (E-9). */
  const fullClasses = useMemo(
    () =>
      groupsWithNoPlacesLeft(instances, (i) => i.class_type_id, (i) => i.remaining).map(
        (g) => g.items[0]!,
      ),
    [instances],
  );

  const selectedClassDates = useMemo(
    () => (selectedClass ? new Set(selectedClass.dates) : null),
    [selectedClass],
  );
  /** Every session of the chosen class in range, full ones included (E-9). */
  const allSessionsForClass = useMemo(
    () => (selectedClass ? instances.filter((i) => i.class_type_id === selectedClass.class_type_id) : []),
    [instances, selectedClass],
  );
  /** Dates whose every session is full: marked "Full" on the calendar, not bookable. */
  const fullDates = useMemo(
    () =>
      new Set(datesWithNoPlacesLeft(allSessionsForClass, (i) => i.instance_date, (i) => i.remaining)),
    [allSessionsForClass],
  );
  /** The chosen date's sessions, full ones included so they can be marked "Full". */
  const sessionsForDate = useMemo(() => {
    if (!selectedDate) return [];
    return allSessionsForClass
      .filter((i) => i.instance_date === selectedDate)
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [allSessionsForClass, selectedDate]);

  // A date whose only session has places is treated as chosen automatically.
  const effectiveInstance =
    selectedInstance ?? sessionForDirectPick(sessionsForDate, (i) => i.remaining);
  const remaining = effectiveInstance?.remaining ?? 0;
  const maxSpots = Math.max(1, Math.min(remaining, MAX_SPOTS));
  const safeSpots = Math.min(Math.max(1, spots), maxSpots);

  const goBack = () => {
    const index = STEPS.indexOf(step);
    if (index <= 0) {
      router.back();
      return;
    }
    setStep(STEPS[index - 1]!);
  };

  const stepIndex = Math.max(0, STEPS.indexOf(step));
  // Header arrow steps back a page (hidden on the first step); the ✕ exits.
  // Not once the booking exists: back would reopen its filled-in details, one tap from a duplicate.
  const [created, setCreated] = useState(false);
  const chrome = <BookingWizardHeader canGoBack={stepIndex > 0 && !created} onBack={goBack} />;
  useReportBookingForm({ started: selectedClass !== null, back: stepIndex > 0 ? goBack : null });

  // ----- class step -----
  if (step === 'class') {
    return (
      <View style={styles.container}>
        {chrome}
        <WizardStepIndicator currentStep={stepIndex} labels={STEP_LABELS} />
        {offeringsQuery.isLoading ? (
          <LoadingState message="Loading classes…" />
        ) : offeringsQuery.isError ? (
          <ErrorState
            /* The server's own copy when it sent one — a fail-closed 503 reads
               "Availability is temporarily unavailable. Please try again in a
               moment.", which is both more accurate and more reassuring than a
               generic failure. Falls back for network errors, which carry none. */
            message={
              offeringsQuery.error instanceof ApiError
                ? offeringsQuery.error.message
                : "Couldn't load classes."
            }
            onRetry={() => void offeringsQuery.refetch()}
          />
        ) : classes.length === 0 && fullClasses.length === 0 ? (
          <EmptyState
            title="No classes available"
            message="There are no bookable classes scheduled in the next 90 days."
          />
        ) : (
          <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            <StepHeading title="Choose a class" />
            {classes.map((c) => (
              <SelectableRow
                key={c.class_type_id}
                title={c.class_name}
                accentColour={c.colour}
                subtitle={c.instructor_name ? `with ${c.instructor_name}` : c.description}
                meta={`${c.session_count} session${c.session_count === 1 ? '' : 's'} available${
                  c.venue_name ? ` · at ${c.venue_name}` : ''
                }`}
                trailing={offeringPriceLabel(c.price_pence, c.payment_requirement, c.deposit_amount_pence, {
                  fromPrefix: true,
                })}
                selected={selectedClass?.class_type_id === c.class_type_id}
                onPress={() => {
                  setSelectedClass(c);
                  setSelectedDate(null);
                  setSelectedInstance(null);
                  setSpots(1);
                  // Open the calendar on the first month that has a session.
                  setMonthAnchor(c.dates[0] ?? today);
                  setStep('date');
                }}
              />
            ))}
            {fullClasses.map((c) => (
              <SelectableRow
                key={`full-${c.class_type_id}`}
                title={c.class_name}
                accentColour={c.colour}
                subtitle={c.instructor_name ? `with ${c.instructor_name}` : c.description}
                meta={`Every upcoming session is full${c.venue_name ? ` · at ${c.venue_name}` : ''}`}
                trailing="Full"
                disabled
                accessibilityLabel={`${c.class_name}, full`}
              />
            ))}
          </ScrollView>
        )}
      </View>
    );
  }

  // ----- date step -----
  if (step === 'date' && selectedClass) {
    return (
      <View style={styles.container}>
        {chrome}
        <WizardStepIndicator currentStep={stepIndex} labels={STEP_LABELS} />
        <MonthDatePicker
          title="Pick a date"
          availabilityHint="Green dates have a scheduled class."
          monthAnchor={monthAnchor}
          onChangeMonth={setMonthAnchor}
          today={today}
          selectedDate={selectedDate}
          onSelectDate={(iso) => {
            setSelectedDate(iso);
            setSelectedInstance(null);
            setSpots(1);
          }}
          availableDates={selectedClassDates}
          unavailableDates={fullDates}
          unavailableLabel="Full"
          unavailableLegend="Full: every place on that date is taken."
          canContinue={!!selectedDate}
          onContinue={() => setStep('session')}
          timeZone={timeZone}
        />
      </View>
    );
  }

  // ----- session + spots step -----
  if (step === 'session' && selectedClass && selectedDate) {
    const multiple = sessionsForDate.length > 1;
    return (
      <View style={styles.container}>
        {chrome}
        <WizardStepIndicator currentStep={stepIndex} labels={STEP_LABELS} />
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          <StepHeading
            title={multiple ? 'Choose a session' : 'Confirm session'}
            subtitle={`${selectedClass.class_name} · ${formatBookingDate(selectedDate)}`}
          />
          {sessionsForDate.map((s) => (
            <SelectableRow
              key={s.instance_id}
              title={formatBookingTime(s.start_time)}
              subtitle={s.instructor_name ? `with ${s.instructor_name}` : null}
              meta={`${formatDurationMinutes(s.duration_minutes)} · ${remainingLabel(s.remaining)}`}
              // A full session is listed so staff can see it, but cannot be picked (E-9).
              disabled={s.remaining <= 0}
              accessibilityLabel={
                s.remaining <= 0 ? `${formatBookingTime(s.start_time)}, full` : undefined
              }
              selected={effectiveInstance?.instance_id === s.instance_id}
              onPress={() => {
                setSelectedInstance(s);
                setSpots((prev) => Math.min(prev, Math.max(1, Math.min(s.remaining, MAX_SPOTS))));
              }}
            />
          ))}

          {effectiveInstance && maxSpots > 1 ? (
            <View style={styles.spotsBlock}>
              <Stepper
                label="Spots"
                value={String(safeSpots)}
                onDecrement={() => setSpots((p) => Math.max(1, p - 1))}
                onIncrement={() => setSpots((p) => Math.min(maxSpots, p + 1))}
              />
              <Text variant="caption" tone="muted">
                {remainingLabel(remaining)}
              </Text>
            </View>
          ) : null}

          <Button
            label="Continue"
            fullWidth
            disabled={!effectiveInstance}
            onPress={() => {
              setSelectedInstance(effectiveInstance);
              setStep('guest');
            }}
          />
        </ScrollView>
      </View>
    );
  }

  // ----- guest step -----
  if (step === 'guest') {
    return (
      <View style={styles.container}>
        {chrome}
        <WizardStepIndicator currentStep={stepIndex} labels={STEP_LABELS} />
        <GuestDetailsStep
          value={guest}
          onChange={setGuest}
          onContinue={() => setStep('confirm')}
          isWalkIn={source === 'walk-in'}
          source={source}
          onSourceChange={setSource}
          phoneDefaultCountry={phoneDefaultCountry}
          onPickExistingContact={() => setReturningGuest(true)}
          onClearExistingContact={() => setReturningGuest(false)}
        />
      </View>
    );
  }

  // ----- confirm step -----
  if (step === 'confirm' && effectiveInstance && selectedClass) {
    const inst = effectiveInstance;
    const hasDeposit =
      inst.payment_requirement === 'deposit' && (inst.deposit_amount_pence ?? 0) > 0;
    const totalPence = inst.price_pence != null ? inst.price_pence * safeSpots : null;
    const first = guest.first_name.trim();
    const last = guest.last_name.trim();
    const comment = (guest.special_requests ?? '').trim();
    // A collective's listed class books for the collective; this venue's own
    // unlisted class books as its own (E-5, web `staffCreateOwnerVenueId`).
    const createOwnerVenueId = staffCreateOwnerVenueId(ownerVenueId, inst);

    return (
      <View style={styles.container}>
        {chrome}
        <WizardStepIndicator currentStep={stepIndex} labels={STEP_LABELS} />
        <BookingFlowConfirm
          timeZone={timeZone}
          source={source}
          onSourceChange={setSource}
          // A listed class books for the collective: the card line answers for the member hosting
          // it (only when the server names that member).
          collectiveForm={isCollective && Boolean(inst.venue_id)}
          bookingVenueId={inst.venue_id ?? null}
          signedInVenueId={signedInVenueId ?? null}
          headerTitle={inst.venue_name ? `${selectedClass.class_name} at ${inst.venue_name}` : selectedClass.class_name}
          headerSubtitle={`${formatDurationMinutes(inst.duration_minutes)}${inst.instructor_name ? ` · with ${inst.instructor_name}` : ''}`}
          rows={[
            { label: 'Date', value: formatBookingDate(inst.instance_date) },
            { label: 'Time', value: formatBookingTime(inst.start_time) },
            { label: 'Spots', value: String(safeSpots) },
          ]}
          totalPence={totalPence}
          // The server multiplies the PER-PERSON deposit by the party size
          // (bookings/route.ts: `classDepPerPerson * party_size`), so showing the
          // configured figure quoted the client a fraction of what they are asked
          // to pay — and the success screen, which echoes the server, then
          // contradicted it.
          depositPence={hasDeposit ? (inst.deposit_amount_pence ?? 0) * safeSpots : null}
          paymentRequirement={inst.payment_requirement}
          cardHoldFeePerUnitPence={inst.deposit_amount_pence}
          cardHoldUnits={safeSpots}
          guestName={[first, last].filter(Boolean).join(' ')}
          successTitle="Class booking confirmed"
          successSubtitle={`${selectedClass.class_name} on ${formatBookingDate(inst.instance_date)} at ${formatBookingTime(inst.start_time)}.`}
          buildPayload={({ source, requireDeposit }) => ({
            booking_date: inst.instance_date,
            booking_time: inst.start_time.slice(0, 5),
            party_size: safeSpots,
            class_instance_id: inst.instance_id,
            first_name: first,
            last_name: last,
            phone: normalizePhone(guest.phone, phoneDefaultCountry),
            email: guest.email.trim() || undefined,
            ...(comment ? { dietary_notes: comment } : {}),
            source,
            ...(hasDeposit && requireDeposit && source !== 'walk-in' ? { require_deposit: true } : {}),
            ...(returningGuest ? { returning_guest: true } : {}),
            // The picked client (web roles plan §5.6): joins the booking to them.
            ...(guest.guest_id ? { guest_id: guest.guest_id } : {}),
            ...(createOwnerVenueId ? { owner_venue_id: createOwnerVenueId } : {}),
          })}
          onCreated={(bookingId) => {
            setCreated(true);
            track(ANALYTICS_EVENTS.createBookingCompleted, { mode: 'class' });
            onCreated(bookingId);
          }}
        />
      </View>
    );
  }

  // Fallback — a prerequisite went missing; send the user back to the start.
  return (
    <View style={styles.container}>
      {chrome}
      <WizardStepIndicator currentStep={0} labels={STEP_LABELS} />
      <EmptyState
        title="Start again"
        message="Pick a class to continue."
        actionLabel="Choose a class"
        onAction={() => setStep('class')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // No bottom padding — see the note in ServiceBookingFlow.
  container: { flex: 1, gap: spacing.base },
  list: { gap: spacing.md, paddingBottom: spacing.lg },
  spotsBlock: { gap: spacing.xs, paddingVertical: spacing.sm },
});
