import { Pressable, StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { VisitSummary } from '@/components/bookings/VisitSummary';
import { HiddenContactValue } from '@/components/roles/HiddenContact';
import { ClientAlertsStrip } from '@/components/treatment-records/ClientAlertsStrip';
import { BookingLocationCallout } from '@/components/bookings/BookingLocationCallout';
import { ContactRow } from '@/components/bookings/detail/DetailRows';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { MetaChip } from '@/components/ui/MetaChip';
import { Text } from '@/components/ui/Text';
import type { BookingDetailView } from '@/lib/booking/booking-detail-view-model';
import type { resolveAppointmentVisit } from '@/lib/booking/appointment-visit';
import { visitHistoryCountLabel } from '@/lib/booking/guest-visit-history';
import { canChangeVisitServiceStatus, type LinkedDetailPolicy } from '@/lib/linked/linked-detail-policy';
import { formatPhoneForDisplay } from '@/lib/phone/e164';
import type { useContactLinks } from '@/lib/phone/contact-links';
import type { useGroupVisitBookings } from '@/lib/queries/useGroupVisit';
import type { DiaryScope } from '@/lib/roles/roles';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { BookingDetail } from '@/types/booking-detail';

/**
 * The booking detail's hero (codebase health plan 5.4.2): who the client is, the visit at a glance
 * (when, how long, each service, the money badges), where to be, attendance, and how to reach them.
 * Moved verbatim from `BookingDetailContent`; what it shows comes from the panel's view model.
 */
type BookingHeroCardProps = {
  booking: BookingDetail;
  /** The panel's view model. */
  view: BookingDetailView;
  visit: ReturnType<typeof resolveAppointmentVisit>;
  groupVisitQuery: Pick<ReturnType<typeof useGroupVisitBookings>, 'data'>;
  policy: LinkedDetailPolicy;
  diary: DiaryScope;
  detailPending: boolean;
  openGuestContact: (() => void) | null;
  contactLinks: ReturnType<typeof useContactLinks>;
};

export function BookingHeroCard({
  booking,
  view,
  visit,
  groupVisitQuery,
  policy,
  diary,
  detailPending,
  openGuestContact,
  contactLinks,
}: BookingHeroCardProps) {
  const { colors } = useTheme();
  const {
    guestName, isTable, modelLabel, partyLabel, visitPending, headerStatus, guestHistory,
    guestHistoryBusiness, durationMinutes, practitionerName, dateLabel, timeRangeLabel, serviceName, staffLocation,
    statusVisual, isAppointmentBooking, treatmentGuestId, treatmentRecordsShown, guestEmail,
    guestPhone, showHiddenContact, guestConfirmed, staffConfirmed, arrived, attendanceRelevant,
    summaryBadges,
  } = view;
  const attendanceBadges =
    attendanceRelevant && (guestConfirmed || staffConfirmed || arrived) ? (
      <View style={styles.heroBadges}>
        {guestConfirmed ? <Badge label="Client confirmed" tone="success" /> : null}
        {staffConfirmed ? <Badge label="Staff confirmed" tone="success" /> : null}
        {arrived ? <Badge label="Arrived" tone="accent" /> : null}
      </View>
    ) : null;

  return (
    <Card padded={false} style={styles.hero}>
      <View style={[styles.heroAccent, { backgroundColor: statusVisual.backgroundColor }]} />
      <View style={styles.heroInner}>
        <View style={styles.headerRow}>
          <Avatar name={guestName} size={52} />
          <View style={styles.headerText}>
            <View style={styles.guestNameRow}>
              <Text variant="heading" numberOfLines={1} style={styles.guestNameText}>
                {guestName}
              </Text>
              {openGuestContact ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${guestName} in Clients`}
                  hitSlop={8}
                  onPress={openGuestContact}
                  style={({ pressed }) => [styles.openContact, { opacity: pressed ? 0.55 : 1 }]}>
                  <SymbolView
                    name={{
                      ios: 'person.crop.circle',
                      android: 'account_circle',
                      web: 'account_circle',
                    }}
                    tintColor={colors.brand}
                    size={20}
                  />
                </Pressable>
              ) : null}
            </View>
            <Text variant="caption" tone="muted">
              {visitHistoryCountLabel(guestHistory, guestHistoryBusiness)}
            </Text>
          </View>
        </View>

        {/* The client's alerts (web plan TR24), for someone who reaches treatment records. */}
        {treatmentRecordsShown && treatmentGuestId ? (
          <View style={styles.heroAlerts}>
            <ClientAlertsStrip guestId={treatmentGuestId} />
          </View>
        ) : null}

        {/* The visit at a glance (web #190): when and how long, each service with
            its time, length, status and price, the total, and what is owed. */}
        <View style={[styles.heroBlock, { borderTopColor: colors.border }]}>
          <VisitSummary
            booking={booking}
            visit={visit}
            visitRows={groupVisitQuery.data ?? []}
            visitLoading={visitPending}
            headerStatus={headerStatus}
            isTable={isTable}
            dateLabel={dateLabel}
            timeLabel={timeRangeLabel}
            durationMinutes={durationMinutes}
            serviceName={serviceName}
            practitionerName={practitionerName}
            guestHistory={guestHistory}
            badges={summaryBadges}
            // Start and Complete are per service (web #187), under the same edit
            // grant as the header's actions — for a partner's visit too, as its
            // bars on the diary already allow (see `canChangeVisitServiceStatus`).
            canChangeServiceStatus={canChangeVisitServiceStatus(policy, isTable)}
            // View only and Hidden: each service's Start and Complete follow its own calendar.
            canChangeRow={diary.restricted ? diary.allows : undefined}
            detailHydrating={detailPending}
            today={view.today}
          />

          {/* Party and model chips only where they say something: a table,
              class, event or resource. An appointment's length and services are
              in the summary. */}
          {!isAppointmentBooking || isTable ? (
            <View style={styles.metaRow}>
              <MetaChip
                icon={{ ios: 'person.2.fill', android: 'group', web: 'group' }}
                label={partyLabel}
              />
              {modelLabel ? (
                <MetaChip icon={{ ios: 'tag', android: 'sell', web: 'sell' }} label={modelLabel} />
              ) : null}
            </View>
          ) : null}

          {/* Above the badges on purpose: for an off-site or online booking, where
              to be outranks the deposit state for whoever is about to travel. */}
          {staffLocation ? (
            <View style={styles.locationCallout}>
              <BookingLocationCallout view={staffLocation} />
            </View>
          ) : null}

          {/* Occasion and attendance: facts the summary does not carry. The
              deposit / card-hold badges sit beside the status in the summary. */}
          {(isTable && booking.occasion?.trim()) || attendanceBadges ? (
            <View style={styles.heroBadges}>
              {isTable && booking.occasion?.trim() ? (
                <Badge label={booking.occasion} tone="accent" />
              ) : null}
              {guestConfirmed ? <Badge label="Client confirmed" tone="success" /> : null}
              {staffConfirmed ? <Badge label="Staff confirmed" tone="success" /> : null}
              {arrived ? <Badge label="Arrived" tone="accent" /> : null}
            </View>
          ) : null}
        </View>

        {/* Contact (Call, Email and the other quick actions are in the bar's More menu, DD-16) */}
        {guestPhone || guestEmail || showHiddenContact ? (
          <View style={[styles.heroBlock, { borderTopColor: colors.border }]}>
            {/* Roles plan §5.6: "Hidden" with the tip, and no call or email
                actions, for someone whose business hides client contacts. */}
            {showHiddenContact ? (
              <View style={styles.contactLine}>
                <HiddenContactValue variant="bodySmall" label="Phone and email" showTip />
              </View>
            ) : null}
            {guestPhone ? (
              <ContactRow
                icon={{ ios: 'phone.fill', android: 'call', web: 'call' }}
                value={formatPhoneForDisplay(guestPhone)}
                accessibilityLabel={`Call ${guestName}`}
                onPress={() => contactLinks.call(guestPhone)}
              />
            ) : null}
            {guestEmail ? (
              <ContactRow
                icon={{ ios: 'envelope.fill', android: 'mail', web: 'mail' }}
                value={guestEmail}
                accessibilityLabel={`Email ${guestName}`}
                onPress={() => contactLinks.email(guestEmail)}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  contactLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  guestNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  guestNameText: {
    flexShrink: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  hero: {
    overflow: 'hidden',
    flexDirection: 'row',
  },
  heroAccent: {
    width: 4,
  },
  heroAlerts: {
    marginTop: spacing.md,
  },
  heroBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  heroBlock: {
    marginTop: spacing.base,
    paddingTop: spacing.base,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
  heroInner: {
    flex: 1,
    padding: spacing.base,
  },
  locationCallout: {
    marginTop: spacing.md,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  openContact: {
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
});
