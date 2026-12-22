/**
 * The Services screen's edit and create sheet (codebase health plan 5.5, services): the form, and
 * the steps that stand in for it (the bookings left behind, one calendar's values, switching a page
 * service off, clearing calendars' values). Moved verbatim from `app/(app)/manage/services.tsx`,
 * which keeps the state, the save and the lookups and hands them in; the one-line summaries of the
 * collapsed sections and the percentage fee's example, read only here, moved with it.
 */
import { useState, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import type { AddonGroupEditorTarget } from '@/components/manage/AddonGroupEditorSheet';
import { AddonLinksEditor } from '@/components/manage/AddonLinksEditor';
import { BookingIntervalEditor } from '@/components/manage/BookingIntervalEditor';
import type { FollowOnGroupEditorTarget } from '@/components/manage/FollowOnGroupEditorSheet';
import { FollowOnLinksEditor, linkedFollowOnIds } from '@/components/manage/FollowOnLinksEditor';
import { VariantsEditor } from '@/components/manage/VariantsEditor';
import { BillingLockSaveNote } from '@/components/billing/BillingLockNotice';
import { ComplianceRequirementsEditor } from '@/components/compliance/ComplianceRequirementsEditor';
import { ChoiceRow } from '@/components/linked/setup/ChoiceRow';
import { CalendarValuesStep } from '@/components/services/collective/CalendarValuesStep';
import { MemberAddServiceBox, type MemberAskHost } from '@/components/services/collective/MemberAskHost';
import { CollectiveCalendarsSection } from '@/components/services/collective/CollectiveCalendarsSection';
import { ServiceBookingRulesSection } from '@/components/services/manage/ServiceBookingRulesSection';
import { ServicePaymentSection } from '@/components/services/manage/ServicePaymentSection';
import { ServiceStaffMaySection } from '@/components/services/manage/ServiceStaffMaySection';
import { ProcessingTimeBlocksEditor } from '@/components/services/ProcessingTimeBlocksEditor';
import { ServiceCustomAvailabilityEditor } from '@/components/services/ServiceCustomAvailabilityEditor';
import { ServiceLocationSection } from '@/components/services/ServiceLocationSection';
import { ServiceRemovalBookingsPanel } from '@/components/services/ServiceRemovalBookingsPanel';
import { Button } from '@/components/ui/Button';
import { CollapsibleCard } from '@/components/ui/CollapsibleCard';
import { useDiscardGuard } from '@/components/ui/DiscardGuard';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import {
  describeBookingStartTimes,
  normalizeBookingIntervalMinutes,
  sanitizeBookingStartTimes,
} from '@/lib/appointments/booking-interval';
import { cardHoldPercentExampleLine, parseCardHoldPercentInput } from '@/lib/booking/card-hold-fee';
import type { ServiceCategoryRef } from '@/lib/booking/service-categories';
import { areaCopy } from '@/lib/collective-area/copy';
import type { CollectiveCalendarGroup } from '@/lib/collective-area/model';
import type { FollowOnServiceOption } from '@/lib/follow-ons/service-options';
import { parsePoundsToPence } from '@/lib/format';
import type { useAddonGroups } from '@/lib/queries/useAddonGroups';
import type { useFollowOnGroups } from '@/lib/queries/useFollowOnGroups';
import {
  andList,
  calendarValueDefaults,
  calendarValueFlags,
  calendarValuesTarget,
  ownCalendarValuesTarget,
  type CalendarValueFlag,
  type CalendarValuesCleared,
  type CalendarValuesMode,
  type CalendarValuesTarget,
} from '@/lib/services/calendar-values';
import {
  isCalendarsDiffEmpty,
  type CollectiveCalendarRef,
  type CollectiveCalendarsDiff,
} from '@/lib/services/collective-calendars';
import type { venueCollectiveOf } from '@/lib/services/collective-service';
import type { ServiceFormState } from '@/lib/services/service-form';
import {
  COLOUR_OPTIONS,
  LOCATION_TYPE_LABELS,
  STAFF_MAY_FIELDS,
  type StaffMayState,
} from '@/lib/services/service-form-options';
import type { ServiceRemovalMove } from '@/lib/services/service-removal';
import { STAFF_ONLY_LABEL, collectiveNameFromServices, staffOnlyHelp } from '@/lib/services/staff-only';
import type { useServiceRemovalFlow } from '@/lib/services/useServiceRemovalFlow';
import { currencySymbolFor } from '@/lib/services-setup/drafts';
import { TR_COPY } from '@/lib/treatment-records/copy';
import type { useVenueContext } from '@/providers/VenueProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { Practitioner } from '@/types/practitioner';
import type {
  ManagedService,
  PractitionerServiceLink,
  ServiceCollectiveBlock,
} from '@/types/services-manage';

export interface ServiceEditSheetProps {
  /** The form's values and setters. */
  form: ServiceFormState & { isChanged: boolean };
  /** The duration box: re-fits the processing periods to a new length. */
  handleDurationChange: (text: string) => void;
  sheetOpen: boolean;
  closeSheet: () => void;
  handleSave: (opts?: { deactivateConfirmed?: boolean; flagClearConfirmed?: boolean }) => Promise<void>;
  saving: boolean;
  /** The form's error line under its fields. */
  error: string | null;
  writesLocked: boolean;
  isAdmin: boolean;
  complianceEnabled: boolean;
  treatmentRecordsOn: boolean;
  venue: ReturnType<typeof useVenueContext>['venue'];
  services: ManagedService[];
  /** The service being edited, or null for a new one. */
  editTarget: { id: string } | null;
  editingService: ManagedService | null;
  editingCollectiveBlock: ServiceCollectiveBlock | null;
  editingPageMaster: boolean;
  sheetScrollRef: RefObject<ScrollView | null>;
  focusCalendarsRef: MutableRefObject<boolean>;
  // The bookings left behind, a step of this sheet.
  removalSource: 'form' | 'toggle' | null;
  removal: ReturnType<typeof useServiceRemovalFlow>;
  practitioners: Practitioner[];
  calendarOffersService: (calendarId: string, serviceId: string) => boolean;
  handleRemovalCancel: () => void;
  handleRemovalConfirm: (moves: ServiceRemovalMove[]) => Promise<void>;
  // One calendar's values, a step of this sheet.
  valuesStep: { mode: CalendarValuesMode; target: CalendarValuesTarget } | null;
  setValuesStep: Dispatch<SetStateAction<{ mode: CalendarValuesMode; target: CalendarValuesTarget } | null>>;
  handleValuesSaved: (turnedOn: CalendarValueFlag[]) => void;
  ownValuesCalendars: Practitioner[];
  linkForServiceCalendar: (serviceId: string, calendarId: string | null) => PractitionerServiceLink | null;
  // Switching a page service off, and clearing calendars' values, asked as steps.
  deactivateAsk: boolean;
  setDeactivateAsk: Dispatch<SetStateAction<boolean>>;
  flagClearAsk: CalendarValuesCleared[] | null;
  setFlagClearAsk: Dispatch<SetStateAction<CalendarValuesCleared[] | null>>;
  // The collective page.
  serviceCollective: ReturnType<typeof venueCollectiveOf>;
  memberVenueWords: string;
  /** A member adding a service: when clients can book it, and asking the host now; null otherwise. */
  memberAsk: MemberAskHost | null;
  canAddToPage: boolean;
  addingToPage: boolean;
  addToPage: boolean;
  setAddToPage: Dispatch<SetStateAction<boolean>>;
  collectiveCalendars: CollectiveCalendarGroup[];
  newServiceHostGroup: CollectiveCalendarGroup | null;
  newPageCalendars: CollectiveCalendarRef[];
  setNewPageCalendars: Dispatch<SetStateAction<CollectiveCalendarRef[]>>;
  collectiveCalendarsDiff: CollectiveCalendarsDiff;
  setCollectiveCalendarsDiff: Dispatch<SetStateAction<CollectiveCalendarsDiff>>;
  showMemberValues: boolean;
  memberValuesAllowed: boolean;
  setMemberValuesAllowed: Dispatch<SetStateAction<boolean>>;
  // Staff permissions.
  optionsLocked: boolean;
  nameLocked: boolean;
  staffMayLocked: (key: keyof StaffMayState) => boolean;
  staffMaySends: (key: keyof StaffMayState) => boolean;
  // Libraries the form links to, and their editors.
  addonGroupsQuery: ReturnType<typeof useAddonGroups>;
  setAddonEditorContext: Dispatch<SetStateAction<'form' | 'library'>>;
  setAddonGroupEditorTarget: Dispatch<SetStateAction<AddonGroupEditorTarget | null>>;
  followOnGroupsQuery: ReturnType<typeof useFollowOnGroups>;
  followOnServices: FollowOnServiceOption[];
  setFollowOnEditorContext: Dispatch<SetStateAction<'form' | 'library'>>;
  setFollowOnEditorTarget: Dispatch<SetStateAction<FollowOnGroupEditorTarget | null>>;
  categories: ServiceCategoryRef[];
  hasCategories: boolean;
  calendarsForServiceForm: Practitioner[];
  setNewCalendarName: Dispatch<SetStateAction<string>>;
  setAddCalendarError: Dispatch<SetStateAction<string | null>>;
  setAddCalendarOpen: Dispatch<SetStateAction<boolean>>;
  stripeConnected: boolean;
  venueWideRequirementNames: string[];
  isCardHoldSelected: boolean;
  /** Card hold with its fee as a percentage: no fixed fee is used, the service's, an option's or a person's. */
  holdFeeIsPercent: boolean;
}

export function ServiceEditSheet({
  form,
  handleDurationChange,
  sheetOpen,
  closeSheet,
  handleSave,
  saving,
  error,
  writesLocked,
  isAdmin,
  complianceEnabled,
  treatmentRecordsOn,
  venue,
  services,
  editTarget,
  editingService,
  editingCollectiveBlock,
  editingPageMaster,
  sheetScrollRef,
  focusCalendarsRef,
  removalSource,
  removal,
  practitioners,
  calendarOffersService,
  handleRemovalCancel,
  handleRemovalConfirm,
  valuesStep,
  setValuesStep,
  handleValuesSaved,
  ownValuesCalendars,
  linkForServiceCalendar,
  deactivateAsk,
  setDeactivateAsk,
  flagClearAsk,
  setFlagClearAsk,
  serviceCollective,
  memberVenueWords,
  memberAsk,
  canAddToPage,
  addingToPage,
  addToPage,
  setAddToPage,
  collectiveCalendars,
  newServiceHostGroup,
  newPageCalendars,
  setNewPageCalendars,
  collectiveCalendarsDiff,
  setCollectiveCalendarsDiff,
  showMemberValues,
  memberValuesAllowed,
  setMemberValuesAllowed,
  optionsLocked,
  nameLocked,
  staffMayLocked,
  staffMaySends,
  addonGroupsQuery,
  setAddonEditorContext,
  setAddonGroupEditorTarget,
  followOnGroupsQuery,
  followOnServices,
  setFollowOnEditorContext,
  setFollowOnEditorTarget,
  categories,
  hasCategories,
  calendarsForServiceForm,
  setNewCalendarName,
  setAddCalendarError,
  setAddCalendarOpen,
  stripeConnected,
  venueWideRequirementNames,
  isCardHoldSelected,
  holdFeeIsPercent,
}: ServiceEditSheetProps) {
  const { colors } = useTheme();
  const [valuesTyped, setValuesTyped] = useState(false);
  // The form is long and is filled in between clients: every way out asks before losing it (AS-3).
  const guard = useDiscardGuard({
    dirty:
      form.isChanged ||
      valuesTyped ||
      !isCalendarsDiffEmpty(collectiveCalendarsDiff) ||
      (addingToPage && newPageCalendars.length > 0) ||
      (editingPageMaster && memberValuesAllowed !== (editingCollectiveBlock?.member_values_locked !== true)),
    onClose: closeSheet,
    busy: saving,
    title: editTarget ? 'Discard your changes?' : 'Discard this service?',
    message: editTarget
      ? "You have changed this service and the changes aren't saved."
      : "This service isn't saved yet, so everything you have entered will be lost.",
    discardLabel: editTarget ? undefined : 'Discard service',
  });
  const {
    name,
    setName,
    description,
    setDescription,
    recordTemplate,
    setRecordTemplate,
    duration,
    buffer,
    setBuffer,
    price,
    setPrice,
    deposit,
    setDeposit,
    paymentReq,
    setPaymentReq,
    holdFeeMode,
    setHoldFeeMode,
    holdFeePercent,
    setHoldFeePercent,
    colour,
    setColour,
    categoryId,
    setCategoryId,
    advanceDays,
    setAdvanceDays,
    noticeHours,
    setNoticeHours,
    cancelHours,
    setCancelHours,
    sameDay,
    setSameDay,
    bookingInterval,
    setBookingInterval,
    bookingMinuteMarks,
    setBookingMinuteMarks,
    bookingStartTimes,
    setBookingStartTimes,
    setPractitionerIds,
    practitionerIds,
    isActive,
    setIsActive,
    staffOnly,
    setStaffOnly,
    setStaffMay,
    locationType,
    setLocationType,
    meetingUrl,
    setMeetingUrl,
    meetingInfo,
    setMeetingInfo,
    urlError,
    setUrlError,
    processingDrafts,
    setProcessingDrafts,
    customAvailEnabled,
    setCustomAvailEnabled,
    customSchedule,
    setCustomSchedule,
    variantDrafts,
    setVariantDrafts,
    expandedVariantKey,
    setExpandedVariantKey,
    addonLinks,
    setAddonLinks,
    followOnIds,
    setFollowOnIds,
  } = form;

  // Admin "multiple options" mode — hides the base duration/price fields and the
  // parent processing-time editor, which the options below supersede (web parity).
  const usesVariants = isAdmin && variantDrafts.length > 0;
  /**
   * The percentage fee's live example, "On a £90.00 booking: £45.00": the service's price, or with
   * options the first offered option that has one (the price the parent takes on save).
   */
  const holdPercentExample = holdFeeIsPercent
    ? cardHoldPercentExampleLine(
        parseCardHoldPercentInput(holdFeePercent),
        usesVariants
          ? (variantDrafts
              .filter((d) => d.isActive)
              .map((d) => parsePoundsToPence(d.price))
              .find((p): p is number => p != null && p > 0) ?? null)
          : (parsePoundsToPence(price) ?? null),
      )
    : null;

  // One-line summaries for the collapsed advanced sections in the service sheet.
  // Pure presentation — derived from the live form state, never persisted.
  const bookingRulesSummary = `${advanceDays ? `${advanceDays}d ahead` : 'Book ahead not set'} · ${noticeHours || '0'}h notice${
    sameDay ? '' : ' · no same-day'
  }`;
  const staffMayCount = STAFF_MAY_FIELDS.reduce((n, { key }) => n + (staffMaySends(key) ? 1 : 0), 0);
  const staffMaySummary =
    staffMayCount === 0 ? 'None' : `${staffMayCount} of ${STAFF_MAY_FIELDS.length} allowed`;
  const locationSummary = LOCATION_TYPE_LABELS[locationType];
  // Fixed times win over the interval in the engine, so they must win in the
  // summary too — otherwise a collapsed card reads "Every 15 min" for a service
  // that only ever offers 9:20 and 11:30.
  const bookingStartTimesForSummary = sanitizeBookingStartTimes(bookingStartTimes);
  const bookingIntervalSummary =
    bookingStartTimesForSummary.length > 0
      ? describeBookingStartTimes(bookingStartTimesForSummary)
      : `Every ${normalizeBookingIntervalMinutes(bookingInterval)} min${
          bookingMinuteMarks !== null ? ' · restricted' : ''
        }`;
  const processingSummary =
    processingDrafts.length === 0
      ? 'None'
      : `${processingDrafts.length} period${processingDrafts.length === 1 ? '' : 's'}`;
  const customAvailSummary = customAvailEnabled ? 'On' : 'Off';
  const optionsSummary =
    variantDrafts.length === 0
      ? 'One fixed offering'
      : `${variantDrafts.length} option${variantDrafts.length === 1 ? '' : 's'}`;
  const addonsSummary =
    addonLinks.length === 0
      ? 'None'
      : `${addonLinks.length} group${addonLinks.length === 1 ? '' : 's'}`;
  const followOnLinkedCount = linkedFollowOnIds(
    followOnIds,
    editTarget?.id ?? null,
    followOnGroupsQuery.data?.groups ?? [],
  ).length;
  const followOnSummary =
    followOnLinkedCount === 0 ? 'None' : `${followOnLinkedCount} group${followOnLinkedCount === 1 ? '' : 's'}`;


  return (
    <Sheet visible={sheetOpen} {...guard.sheetProps} maxHeight="92%" fill>
      {/* The bookings-left-behind question is a STEP of this sheet, never a
          second Sheet over it ([[ios-no-stacked-modals]]). The form's state is
          untouched behind it, so Cancel returns to the edit as it stood. */}
      {removalSource === 'form' && removal.confirmation ? (
        <View style={styles.sheetBodyWrap}>
          <ServiceRemovalBookingsPanel
            confirmation={removal.confirmation}
            calendars={practitioners}
            offersService={calendarOffersService}
            saving={removal.saving}
            failures={removal.failures}
            error={removal.error}
            onCancel={handleRemovalCancel}
            onConfirm={(moves) => void handleRemovalConfirm(moves)}
          />
        </View>
      ) : (
      <>
      {/* One calendar's own values: a STEP of this sheet too. The form stays mounted behind it,
          hidden, so Back returns to it scrolled where it was and with nothing lost. */}
      {valuesStep && editingService ? (
        <CalendarValuesStep
          key={`${valuesStep.mode}:${valuesStep.target.calendarId}`}
          mode={valuesStep.mode}
          collectiveId={editingCollectiveBlock?.collective_id ?? null}
          serviceName={editingService.name}
          target={valuesStep.target}
          flags={calendarValueFlags(editingService)}
          defaults={calendarValueDefaults(editingService)}
          currencySymbol={currencySymbolFor(venue?.currency)}
          hasOptions={(editingService.variants ?? []).some((v) => (v as { is_active?: boolean }).is_active !== false)}
          onSaved={handleValuesSaved}
          onBack={() => setValuesStep(null)}
          onTyped={setValuesTyped}
        />
      ) : null}
      {/* Switching off a page service asks first, as a step of this sheet too (CQ-13). */}
      {deactivateAsk && editingService?.collective ? (
        <View style={[styles.sheetBodyWrap, styles.sectionStack]}>
          <Text variant="subheading">{areaCopy('svc.deactivate.title', { service: name.trim() || editingService.name })}</Text>
          <Text variant="bodySmall" tone="secondary">
            {areaCopy('svc.deactivate.message', {
              service: name.trim() || editingService.name,
              collective: editingService.collective.collective_name,
              venueList: memberVenueWords,
            })}
          </Text>
          <View style={styles.actions}>
            <Button
              label={areaCopy('ov.bulk.confirm.back')}
              variant="secondary"
              style={styles.flex1}
              disabled={saving}
              onPress={() => setDeactivateAsk(false)}
            />
            <Button
              label={areaCopy('svc.deactivate.confirm')}
              variant="danger"
              style={styles.flex1}
              loading={saving}
              onPress={() => {
                setDeactivateAsk(false);
                void handleSave({ deactivateConfirmed: true });
              }}
            />
          </View>
        </View>
      ) : null}
      {flagClearAsk ? (
        <View style={[styles.sheetBodyWrap, styles.sectionStack]}>
          <Text variant="subheading">{areaCopy('svc.flagClear.title')}</Text>
          <Text variant="bodySmall" tone="secondary">
            {areaCopy('svc.flagClear.message')}
          </Text>
          {flagClearAsk.map((clear) => (
            <Text key={clear.calendarId} variant="bodySmall">
              {areaCopy('svc.flagClear.row', { calendar: clear.calendarName, fields: andList(clear.fields) })}
            </Text>
          ))}
          <View style={styles.actions}>
            <Button
              label={areaCopy('ov.bulk.confirm.back')}
              variant="secondary"
              style={styles.flex1}
              disabled={saving}
              onPress={() => setFlagClearAsk(null)}
            />
            <Button
              label={areaCopy('svc.flagClear.confirm')}
              variant="danger"
              style={styles.flex1}
              loading={saving}
              onPress={() => {
                setFlagClearAsk(null);
                void handleSave({ deactivateConfirmed: true, flagClearConfirmed: true });
              }}
            />
          </View>
        </View>
      ) : null}
      <View
        style={[
          styles.sheetBodyWrap,
          (valuesStep && editingService) || (deactivateAsk && editingService?.collective) || flagClearAsk
            ? styles.hidden
            : null,
        ]}>
        <Text variant="overline" tone="muted">
          {editTarget ? 'Edit service' : 'New service'}
        </Text>

        <ScrollView
          ref={sheetScrollRef}
          style={styles.sheetScroll}
          contentContainerStyle={styles.sheetBody}
          keyboardShouldPersistTaps="handled">
          {canAddToPage && serviceCollective ? (
            <ChoiceRow
              kind="checkbox"
              selected={addToPage}
              title={areaCopy('svc.add.onPageCheckbox', { collective: serviceCollective.name })}
              summary={areaCopy('svc.add.onPageHelp', { venueList: memberVenueWords, collective: serviceCollective.name })}
              disabled={saving}
              onPress={() => setAddToPage((on) => !on)}
            />
          ) : null}
          {memberAsk ? <MemberAddServiceBox member={memberAsk} disabled={saving} /> : null}
          <Input label="Name" value={name} onChangeText={setName} maxLength={200} />
          <Input
            label="Description (optional)"
            value={description}
            onChangeText={setDescription}
            multiline
            style={styles.multiline}
            maxLength={1000}
          />
          {treatmentRecordsOn && isAdmin && recordTemplate !== null ? (
            <Input
              label={TR_COPY.serviceTemplateLabel}
              helper={TR_COPY.serviceTemplateHint}
              value={recordTemplate}
              onChangeText={setRecordTemplate}
              multiline
              optional
              style={styles.multiline}
              maxLength={4000}
            />
          ) : null}
          {!usesVariants ? (
            <View style={styles.moneyRow}>
              <View style={styles.moneyField}>
                <Input
                  label="Duration (mins)"
                  value={duration}
                  onChangeText={handleDurationChange}
                  keyboardType="number-pad"
                />
              </View>
              <View style={styles.moneyField}>
                <Input
                  label="Buffer (mins)"
                  value={buffer}
                  onChangeText={setBuffer}
                  keyboardType="number-pad"
                />
              </View>
            </View>
          ) : (
            <Text variant="caption" tone="muted">
              Duration, buffer and price are set per option below.
            </Text>
          )}

          {/* Service options (variants) + Add-ons — admin only, web parity: both
              save with the service in a single create/update payload. */}
          {isAdmin ? (
            <>
              <CollapsibleCard
                title="Service options"
                summary={optionsSummary}
                defaultExpanded={variantDrafts.length > 0}>
                <View style={styles.sectionStack}>
                  <Text variant="caption" tone="muted">
                    Add options when clients must pick a version first (e.g. 30 vs 60 minutes). Each
                    has its own duration, price and deposit. Leave empty for one fixed offering.
                  </Text>
                  <VariantsEditor
                    drafts={variantDrafts}
                    onChange={setVariantDrafts}
                    paymentRequirement={paymentReq}
                    holdFeeIsPercent={holdFeeIsPercent}
                    firstOptionSeed={{
                      duration,
                      buffer,
                      price,
                      deposit:
                        paymentReq === 'deposit' || (paymentReq === 'card_hold' && !holdFeeIsPercent) ? deposit : '',
                    }}
                    expandedKey={expandedVariantKey}
                    onExpandedKeyChange={setExpandedVariantKey}
                  />
                </View>
              </CollapsibleCard>

              <CollapsibleCard
                title="Add-ons"
                summary={addonsSummary}
                defaultExpanded={addonLinks.length > 0}>
                <AddonLinksEditor
                  links={addonLinks}
                  onChange={setAddonLinks}
                  // Archived groups are not offered for linking; ones already
                  // linked stay listed so they can be seen and unlinked.
                  groups={(addonGroupsQuery.data?.groups ?? []).filter(
                    (g) => g.is_active || addonLinks.some((link) => link.id === g.id),
                  )}
                  addonsByGroup={addonGroupsQuery.data?.addons_by_group ?? {}}
                  isLoading={addonGroupsQuery.isLoading}
                  error={
                    addonGroupsQuery.isError
                      ? 'Could not load the add-on library. Pull to refresh and try again.'
                      : null
                  }
                  onCreateGroup={() => {
                    setAddonEditorContext('form');
                    setAddonGroupEditorTarget({ mode: 'create' });
                  }}
                  onEditGroup={(group, addons) => {
                    setAddonEditorContext('form');
                    setAddonGroupEditorTarget({ mode: 'edit', group, addons });
                  }}
                />
              </CollapsibleCard>

              <CollapsibleCard
                title="Follow-on services"
                summary={followOnSummary}
                defaultExpanded={followOnLinkedCount > 0}>
                <FollowOnLinksEditor
                  serviceId={editTarget?.id ?? null}
                  value={followOnIds}
                  onChange={setFollowOnIds}
                  groups={followOnGroupsQuery.data?.groups ?? null}
                  services={followOnServices}
                  isLoading={followOnGroupsQuery.isLoading}
                  error={followOnGroupsQuery.isError ? 'We could not load follow-on services. Check your connection, then close this and open it again.' : null}
                  onCreateGroup={() => {
                    setFollowOnEditorContext('form');
                    setFollowOnEditorTarget({
                      mode: 'create',
                      triggerServiceIds: editTarget ? [editTarget.id] : [],
                    });
                  }}
                  onEditGroup={(group) => {
                    setFollowOnEditorContext('form');
                    // The form's own choice wins: a group linked here but not yet saved opens with this
                    // service ticked.
                    const sid = editTarget?.id;
                    setFollowOnEditorTarget({
                      mode: 'edit',
                      group:
                        sid && !group.trigger_service_ids.includes(sid)
                          ? { ...group, trigger_service_ids: [...group.trigger_service_ids, sid] }
                          : group,
                    });
                  }}
                />
              </CollapsibleCard>
            </>
          ) : null}

          {/* Online payment */}
          <ServicePaymentSection
            paymentReq={paymentReq}
            setPaymentReq={setPaymentReq}
            isCardHoldSelected={isCardHoldSelected}
            holdFeeMode={holdFeeMode}
            setHoldFeeMode={setHoldFeeMode}
            usesVariants={usesVariants}
            holdFeeIsPercent={holdFeeIsPercent}
            price={price}
            setPrice={setPrice}
            deposit={deposit}
            setDeposit={setDeposit}
            holdFeePercent={holdFeePercent}
            setHoldFeePercent={setHoldFeePercent}
            holdPercentExample={holdPercentExample}
            stripeConnected={stripeConnected}
          />

          {/* Guest booking rules — collapsed; touched rarely after first setup. */}
          <ServiceBookingRulesSection
            bookingRulesSummary={bookingRulesSummary}
            advanceDays={advanceDays}
            setAdvanceDays={setAdvanceDays}
            noticeHours={noticeHours}
            setNoticeHours={setNoticeHours}
            cancelHours={cancelHours}
            setCancelHours={setCancelHours}
            sameDay={sameDay}
            setSameDay={setSameDay}
          />

          {/* Colour */}
          <Text variant="overline" tone="muted">Calendar colour</Text>
          <View style={styles.swatchRow}>
            {COLOUR_OPTIONS.map((option) => {
              const selected = colour === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityLabel={`Colour ${option}`}
                  accessibilityState={{ selected }}
                  onPress={() => setColour(option)}
                  style={({ pressed }) => [
                    styles.swatch,
                    { backgroundColor: option, opacity: pressed ? 0.7 : 1 },
                    selected
                      ? { borderColor: colors.text, borderWidth: 2.5 }
                      : { borderColor: 'transparent', borderWidth: 2.5 },
                  ]}
                />
              );
            })}
          </View>

          {/* Category — admin only (the non-admin PATCH path is field-restricted).
              "None" lists the service last under "Other services" once the venue
              has categories; a venue with none renders one flat list. */}
          {isAdmin ? (
            <>
              <Text variant="overline" tone="muted">Category</Text>
              {hasCategories ? (
                <View style={styles.calendarWrap}>
                  {[{ id: null as string | null, name: 'None' }, ...categories].map((option) => {
                    const selected = categoryId === option.id;
                    return (
                      <Pressable
                        key={option.id ?? 'none'}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        onPress={() => setCategoryId(option.id)}
                        style={({ pressed }) => [
                          styles.calendarChip,
                          {
                            backgroundColor: selected ? colors.brand : colors.surface,
                            borderColor: selected ? colors.brand : colors.border,
                            opacity: pressed ? 0.75 : 1,
                          },
                        ]}>
                        <Text
                          variant="label"
                          color={selected ? colors.onBrand : colors.textSecondary}
                          numberOfLines={1}>
                          {option.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Text variant="caption" tone="muted">
                  No categories yet. Add headings on the Categories tab to group services on the
                  booking page.
                </Text>
              )}
            </>
          ) : null}

          {/* Offered by — admins pick from the full roster; a non-admin may
              only toggle calendars they manage. Links the service already has
              on other calendars stay in `practitionerIds` (seeded on open) and
              are preserved on save, so a non-admin edit never strips them.
              The host's page service steps this aside for the calendars at every
              venue (web CollectiveCalendarsSection). */}
          {addingToPage && serviceCollective && newServiceHostGroup ? (
            // Every venue's calendars, the host's first (CQ-05). The host's ticks are the form's own
            // calendars, so the create sends them as before; the rest go with the offer.
            <CollectiveCalendarsSection
              mode="new"
              groups={collectiveCalendars}
              itemId={null}
              collectiveName={serviceCollective.name}
              currencySymbol={currencySymbolFor(venue?.currency)}
              value={{
                add: [
                  ...practitionerIds.map((id) => ({ calendar_id: id, venue_id: newServiceHostGroup.venue_id })),
                  ...newPageCalendars,
                ],
                remove: [],
              }}
              onChange={(next) => {
                const hostId = newServiceHostGroup.venue_id;
                const shownHere = new Set(newServiceHostGroup.calendars.filter((c) => c.is_active).map((c) => c.id));
                const hostTicks = next.add.filter((r) => r.venue_id === hostId).map((r) => r.calendar_id);
                setPractitionerIds((prev) => [...new Set([...prev.filter((id) => !shownHere.has(id)), ...hostTicks])]);
                setNewPageCalendars(next.add.filter((r) => r.venue_id !== hostId));
              }}
              disabled={saving}
            />
          ) : editingCollectiveBlock && editingCollectiveBlock.item_id ? (
            <View
              onLayout={(event) => {
                if (!focusCalendarsRef.current) return;
                focusCalendarsRef.current = false;
                sheetScrollRef.current?.scrollTo({ y: event.nativeEvent.layout.y, animated: true });
              }}>
            <CollectiveCalendarsSection
              groups={collectiveCalendars}
              itemId={editingCollectiveBlock.item_id}
              collectiveId={editingCollectiveBlock.collective_id}
              hasOptions={optionsLocked}
              collectiveName={editingCollectiveBlock.collective_name}
              currencySymbol={currencySymbolFor(venue?.currency)}
              value={collectiveCalendarsDiff}
              onChange={setCollectiveCalendarsDiff}
              // Always offered to the host: a value for a setting not yet on turns it on.
              onEditValues={(venueId, calendarId) => {
                const target = calendarValuesTarget(collectiveCalendars, editingCollectiveBlock.item_id, venueId, calendarId);
                if (target) setValuesStep({ mode: 'host', target });
              }}
              hiddenReasons={editingCollectiveBlock.hidden_reasons}
              disabled={saving}
            />
            </View>
          ) : (
          <>
          <Text variant="overline" tone="muted">Offered by</Text>
          {!isAdmin ? (
            <Text variant="caption" tone="muted">
              You can offer this on the calendars you manage.
            </Text>
          ) : null}
          <View style={styles.calendarWrap}>
            {calendarsForServiceForm.map((practitioner) => {
              const selected = practitionerIds.includes(practitioner.id);
              return (
                <Pressable
                  key={practitioner.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  onPress={() =>
                    setPractitionerIds((current) =>
                      selected
                        ? current.filter((id) => id !== practitioner.id)
                        : [...current, practitioner.id],
                    )
                  }
                  style={({ pressed }) => [
                    styles.calendarChip,
                    {
                      backgroundColor: selected ? colors.brand : colors.surface,
                      borderColor: selected ? colors.brand : colors.border,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}>
                  <Text
                    variant="label"
                    color={selected ? colors.onBrand : colors.textSecondary}
                    numberOfLines={1}>
                    {practitioner.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {/* Inline "Add calendar" (admin only) — create a new calendar column
              without leaving the form; the new id is auto-selected on success. */}
          {isAdmin ? (
            <Button
              label="New calendar"
              variant="ghost"
              size="sm"
              onPress={() => {
                setNewCalendarName('');
                setAddCalendarError(null);
                setAddCalendarOpen(true);
              }}
            />
          ) : null}
          {/* Each calendar's own price and times, where the service lets calendars set them
              (admin; the saved calendars only, as the values belong to their links). */}
          {ownValuesCalendars.length > 0 && editingService ? (
            <View style={styles.calendarWrap}>
              {ownValuesCalendars.map((calendar) => (
                <Button
                  key={calendar.id}
                  label={areaCopy('svc.member.view.editValuesFor', { calendar: calendar.name })}
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onPress={() =>
                    setValuesStep({
                      mode: 'own',
                      target: ownCalendarValuesTarget(
                        calendar,
                        editingService.id,
                        linkForServiceCalendar(editingService.id, calendar.id),
                      ),
                    })
                  }
                />
              ))}
            </View>
          ) : null}
          </>
          )}

          <View style={styles.switchRow}>
            <Text variant="bodyMedium">
              {editingPageMaster ? areaCopy('svc.card.activeOffered') : 'Active (visible to clients)'}
            </Text>
            <Switch
              value={isActive}
              onValueChange={setIsActive}
              accessibilityLabel={editingPageMaster ? areaCopy('svc.card.activeOffered') : 'Active (visible to clients)'}
            />
          </View>

          {isAdmin ? (
            <View style={styles.sectionStack}>
              <View style={styles.switchRow}>
                <Text variant="bodyMedium">{STAFF_ONLY_LABEL}</Text>
                <Switch
                  value={staffOnly}
                  onValueChange={setStaffOnly}
                  accessibilityLabel={STAFF_ONLY_LABEL}
                />
              </View>
              <Text variant="caption" tone="muted">
                {staffOnlyHelp(collectiveNameFromServices(services))}
              </Text>
            </View>
          ) : null}

          {/* Admin-only advanced sections — each collapsed by default so the
              common fields above stay reachable without scrolling. The save
              payload, replace-array semantics and validation are unchanged;
              only the presentation is regrouped behind CollapsibleCards. */}
          {isAdmin ? (
            <>
              {/* Staff override permissions */}
              <ServiceStaffMaySection
                staffMaySummary={staffMaySummary}
                showMemberValues={showMemberValues}
                optionsLocked={optionsLocked}
                holdFeeIsPercent={holdFeeIsPercent}
                staffMayLocked={staffMayLocked}
                staffMaySends={staffMaySends}
                setStaffMay={setStaffMay}
                nameLocked={nameLocked}
                editingService={editingService}
                serviceCollective={serviceCollective}
                memberVenueWords={memberVenueWords}
                memberValuesAllowed={memberValuesAllowed}
                setMemberValuesAllowed={setMemberValuesAllowed}
              />

              {/* Location / online-meeting */}
              <CollapsibleCard title="Location" summary={locationSummary}>
                <ServiceLocationSection
                  locationType={locationType}
                  onLocationTypeChange={setLocationType}
                  meetingUrl={meetingUrl}
                  onMeetingUrlChange={(v) => {
                    setMeetingUrl(v);
                    if (urlError) setUrlError(null);
                  }}
                  meetingInfo={meetingInfo}
                  onMeetingInfoChange={setMeetingInfo}
                  urlError={urlError}
                />
              </CollapsibleCard>

              {/* Booking start: interval grid or fixed times of day */}
              <CollapsibleCard
                title="Booking interval &amp; start times"
                summary={bookingIntervalSummary}>
                <BookingIntervalEditor
                  intervalMinutes={bookingInterval}
                  minuteMarks={bookingMinuteMarks}
                  startTimes={bookingStartTimes}
                  // How much of the day one booking occupies, so the editor can
                  // flag fixed times that sit closer together than that.
                  spanMinutes={(Number(duration) || 0) + (Number(buffer) || 0)}
                  onChange={({ intervalMinutes, minuteMarks, startTimes }) => {
                    setBookingInterval(intervalMinutes);
                    setBookingMinuteMarks(minuteMarks);
                    setBookingStartTimes(startTimes);
                  }}
                />
              </CollapsibleCard>

              {/* Processing-time blocks (gaps inside the appointment). Hidden when
                  the service uses options — each option carries its own. */}
              {!usesVariants ? (
                <CollapsibleCard title="Processing time" summary={processingSummary}>
                  <ProcessingTimeBlocksEditor
                    drafts={processingDrafts}
                    onChange={setProcessingDrafts}
                    durationMinutes={Number(duration) || 0}
                    bufferMinutes={Number(buffer) || 0}
                  />
                </CollapsibleCard>
              ) : null}

              {/* Custom availability (per-weekday windows) */}
              <CollapsibleCard title="Custom availability" summary={customAvailSummary}>
                <ServiceCustomAvailabilityEditor
                  enabled={customAvailEnabled}
                  onEnabledChange={setCustomAvailEnabled}
                  schedule={customSchedule}
                  onScheduleChange={setCustomSchedule}
                />
              </CollapsibleCard>
            </>
          ) : (
            <Text variant="caption" tone="muted">
              Location, processing-time blocks, and custom availability are set by your business
              admins.
            </Text>
          )}

          {/* Per-service compliance requirements — admin only, edit-mode only
              (needs a saved service id), and gated on the venue's compliance
              feature flag. Hidden entirely otherwise. */}
          {isAdmin && complianceEnabled && editTarget ? (
            <ComplianceRequirementsEditor
              serviceId={editTarget.id}
              venueWideTypeNames={venueWideRequirementNames}
              complianceEnabled={complianceEnabled}
            />
          ) : null}

          {error ? (
            <Text variant="bodySmall" tone="danger">
              {error}
            </Text>
          ) : null}
        </ScrollView>

        <BillingLockSaveNote />
        <View style={styles.actions}>
          <Button label="Cancel" variant="secondary" style={styles.flex1} onPress={guard.requestClose} />
          <Button
            label={editTarget ? 'Save changes' : 'Create service'}
            style={styles.flex1}
            loading={saving}
            disabled={writesLocked}
            onPress={() => void handleSave()}
          />
        </View>
      </View>
      </>
      )}
    </Sheet>

  );
}

const styles = StyleSheet.create({
  // Sheet — `fill` mode pins the sheet to a fixed height and gives the SafeArea
  // + content wrappers `flex: 1`. The body claims that height (flex: 1) so the
  // ScrollView between the header and the pinned actions can scroll internally;
  // without this the long form expands past the sheet and the Save button (a
  // sibling of the ScrollView) is pushed off-screen. `fill` strips the content
  // wrapper's horizontal padding, so the body restores it here.
  sheetBodyWrap: {
    flex: 1,
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  sheetScroll: {
    flex: 1,
  },
  // The form behind a step of its sheet: kept mounted so it comes back as it was.
  hidden: {
    display: 'none',
  },
  sheetBody: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  // Vertical rhythm for inputs/rows inside a CollapsibleCard body (the card body
  // is a single View, so the sheet-level `gap` doesn't reach these children).
  sectionStack: {
    gap: spacing.md,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  moneyRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  moneyField: {
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  swatch: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
  },
  calendarWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  calendarChip: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  flex1: {
    flex: 1,
  },
});
