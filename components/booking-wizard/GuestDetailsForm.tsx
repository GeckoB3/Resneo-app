import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, View, type TextInput } from 'react-native';

import { PickedClientCard } from '@/components/booking-wizard/PickedClientCard';
import { HiddenContactField } from '@/components/roles/HiddenContact';
import { Input } from '@/components/ui/Input';
import { PhoneWithCountryField } from '@/components/ui/PhoneWithCountryField';
import { Segmented } from '@/components/ui/Segmented';
import { Text } from '@/components/ui/Text';
import { newClientFromSearch } from '@/lib/booking/new-client-from-search';
import { useGuests } from '@/lib/queries/useGuests';
import { ROLES_COPY } from '@/lib/roles/roles';
import { buildGuestSchema, type GuestField } from '@/lib/validation/walk-in-guest';
import { useViewerAccess } from '@/providers/ViewerAccessProvider';
import { minTouchTarget, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import { formatPhoneForDisplay, type CountryCode } from '@/lib/phone/e164';
import type { GuestListItem } from '@/types/guest-list';
import { useClientBlock } from '@/lib/queries/useClientBlock';

export type GuestDetails = {
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  /**
   * The existing client these details came from: picked from search, opened from
   * their profile (`?guestId=`) or a rebook. Sent as `guest_id`, which joins the
   * booking to that client (web roles plan §5.6). Editing a name, phone or email
   * afterwards drops it, so the booking then goes by what was typed.
   */
  guest_id?: string;
  /** Free-text comments / requests (folded into dietary_notes on submit, web parity). */
  special_requests?: string;
  /** Service-delivery address for at-home (`client_address`) services. */
  address_line1?: string;
  address_line2?: string;
  address_city?: string;
  address_postcode?: string;
};

/** What a screen holding the form asks of it at its own button (Continue, or Create). */
export type GuestFormHandle = {
  /** Checks the details and shows what is wrong beside each field. True when they can be used. */
  validate: () => boolean;
};

export type GuestDetailsFormProps = {
  ref?: Ref<GuestFormHandle>;
  value: GuestDetails;
  onChange: (value: GuestDetails) => void;
  /** The form's heading. */
  title?: string;
  /**
   * A picked client shows as one line with Change and Edit details, rather than every field: the
   * form shares its screen with the rest of the booking (UX audit AD-2).
   */
  collapsePicked?: boolean;
  /** Walk-in bookings have NO mandatory fields (web parity). */
  isWalkIn?: boolean;
  /**
   * The phone is needed unless an existing client was picked: a staff group booking's organiser
   * (create-group refuses one without, "Phone number is required"). The field then says so before
   * Continue, rather than reading "optional" and the create failing (found 2026-11-04).
   */
  phoneRequired?: boolean;
  /** When true, pre-fill fields are read-only (rebook flow). */
  readOnlyContact?: boolean;
  /** Fired when an existing/known contact is picked — flags the booking as returning. */
  onPickExistingContact?: () => void;
  /** Fired when the user edits a contact field manually — clears the returning flag. */
  onClearExistingContact?: () => void;
  /**
   * When true, the chosen service is delivered at the client's address — show an
   * address fieldset (line1/town/postcode required). Mirrors the web DetailsStep
   * `collectClientAddress`.
   */
  collectClientAddress?: boolean;
  /**
   * When provided, render a Phone/Walk-in "Booking type" selector at the top of
   * this step, so the source is chosen BEFORE contact details. Used by the
   * class/event/resource flows, where the toggle otherwise only appears on the
   * later confirm step. Contact details are optional for BOTH sources since
   * web #190 (R31-1); keep `isWalkIn` in sync (`source === 'walk-in'`) anyway,
   * since the step still words itself differently for a walk-in.
   */
  source?: 'phone' | 'walk-in';
  onSourceChange?: (source: 'phone' | 'walk-in') => void;
  /**
   * The country the phone picker starts on (web: from the venue's currency,
   * `defaultPhoneCountryForVenueCurrency`). A picked contact's stored number
   * moves the picker to that number's own country.
   */
  phoneDefaultCountry?: CountryCode;
  /**
   * The collective member the booking is at when it is not the signed-in business, for the
   * blocked-client warning (web `booking_venue_id`).
   */
  bookingVenueId?: string | null;
};

const SEARCH_DEBOUNCE_MS = 280;
/** Kept above the keyboard under the search box: the matches, and "Add as a new client". */
const SEARCH_RESULTS_ROOM = 240;
const MIN_SEARCH_LENGTH = 2;

/** A warning while the details belong to a client a business has blocked (web BC7). */
function BlockedClientWarning({ guestId, bookingVenueId }: { guestId: string; bookingVenueId?: string | null }) {
  const { colors } = useTheme();
  const block = useClientBlock(guestId, { bookingVenueId });
  const first = block.data?.blocks?.[0];
  if (!first) return null;
  return (
    <View
      testID="staff-blocked-client-warning"
      accessibilityRole="alert"
      style={[styles.blockedWarning, { backgroundColor: colors.warningSurface, borderColor: colors.warning }]}>
      <Text variant="bodySmall">
        {first.own
          ? 'This client is blocked from booking online. You can still book them here.'
          : `${first.venue_name} has blocked this client from booking online. You can still book them here.`}
      </Text>
    </View>
  );
}

function guestDisplayName(guest: GuestListItem): string {
  return [guest.first_name, guest.last_name].filter(Boolean).join(' ').trim() || 'Unnamed client';
}

function guestMeta(guest: GuestListItem, showContact: boolean): string {
  const visits =
    guest.visit_count > 0 ? `${guest.visit_count} visit${guest.visit_count === 1 ? '' : 's'}` : null;
  return [showContact ? formatPhoneForDisplay(guest.phone) : null, visits].filter(Boolean).join(' · ');
}

/**
 * Guest details — mirrors the web staff DetailsStep: separate First name +
 * Surname, email and phone, ALL optional for every staff source since web #190
 * (a caller in a hurry can still be booked in; without a phone there is no text
 * reminder, without an email no confirmation), plus a comments box. Optional
 * fields say "(optional)". An existing-guest search fills all four contact fields.
 */
/** Address fields whose presence is gated when collecting a client address. */
type AddressField = 'address_line1' | 'address_city' | 'address_postcode';

export function GuestDetailsForm({
  ref,
  value,
  onChange,
  title = 'Client details',
  collapsePicked = false,
  isWalkIn = false,
  phoneRequired = false,
  readOnlyContact = false,
  onPickExistingContact,
  onClearExistingContact,
  collectClientAddress = false,
  source,
  onSourceChange,
  phoneDefaultCountry = 'GB',
  bookingVenueId = null,
}: GuestDetailsFormProps) {
  const { colors } = useTheme();
  // "Can see client phone numbers and emails" (web roles plan §5.6). Off: search matches names
  // only, results show no phone, and a picked client's phone and email read "Hidden". A new
  // client's are typed as usual.
  const { canSeeClientContact } = useViewerAccess();
  const contactHidden = !canSeeClientContact && Boolean(value.guest_id);
  const searchRef = useRef<TextInput>(null);
  const firstNameRef = useRef<TextInput>(null);
  const surnameRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const focusField = (field: GuestField) => {
    const input = { first_name: firstNameRef, last_name: surnameRef, email: emailRef, phone: phoneRef }[field];
    input.current?.focus();
  };
  /** The picked client whose fields are open for editing; anyone else picked shows as one line. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const collapsed = collapsePicked && Boolean(value.guest_id) && editingId !== value.guest_id;
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<GuestField, string>>>({});
  const [searchError, setSearchError] = useState<string>();
  const [addressErrors, setAddressErrors] = useState<Partial<Record<AddressField, string>>>({});
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const guestsQuery = useGuests({
    search: debouncedSearch.length >= MIN_SEARCH_LENGTH ? debouncedSearch : undefined,
    // Clients saved by name alone too, or staff add the same person twice.
    filter: 'all',
    page: 0,
    limit: 8,
  });
  const results =
    debouncedSearch.length >= MIN_SEARCH_LENGTH ? guestsQuery.data?.guests ?? [] : [];

  const pickGuest = (guest: GuestListItem) => {
    onChange({
      ...value,
      first_name: guest.first_name ?? '',
      last_name: guest.last_name ?? '',
      phone: guest.phone ?? '',
      email: guest.email ?? '',
      guest_id: guest.id,
    });
    onPickExistingContact?.();
    setSearchInput('');
    setDebouncedSearch('');
    setFieldErrors({});
    // The search box kept focus, so the keyboard stayed up over Continue (found on a phone, 3 Dec 2026).
    Keyboard.dismiss();
  };

  /** Nobody found, or nobody right: what was typed starts the new client's details (AD-10). */
  const newClient = debouncedSearch.length >= MIN_SEARCH_LENGTH ? newClientFromSearch(debouncedSearch, phoneDefaultCountry) : null;
  const addNewClient = () => {
    if (!newClient) return;
    // Details already typed stay; a picked client's do not become somebody else's.
    const typed = value.guest_id
      ? { first_name: '', last_name: '', phone: '', email: '' }
      : { first_name: value.first_name, last_name: value.last_name, phone: value.phone, email: value.email };
    const next = { ...typed, ...newClient.fields };
    onChange({ ...value, ...next, guest_id: undefined });
    onClearExistingContact?.();
    setSearchInput('');
    setDebouncedSearch('');
    setSearchError(undefined);
    setFieldErrors({});
    const firstEmpty = (['first_name', 'last_name', 'email', 'phone'] as const).find((field) => !next[field].trim());
    if (firstEmpty) focusField(firstEmpty);
    else Keyboard.dismiss();
  };

  /** "Change" on a picked client: back to the search, with their details gone. */
  const clearPickedClient = () => {
    onClearExistingContact?.();
    setEditingId(null);
    setFieldErrors({});
    onChange({ ...value, first_name: '', last_name: '', phone: '', email: '', guest_id: undefined });
  };

  // Manual edits to a contact field break the "known contact" link: clear the flag and the
  // picked client, so the booking goes by what was typed.
  const editContact = (patch: Partial<GuestDetails>) => {
    onClearExistingContact?.();
    // A hidden-contact viewer never had the picked client's phone or email, so leaving that
    // client starts the contact fields empty rather than keeping the blanks the server sent.
    const next: GuestDetails = { ...value, ...patch, guest_id: undefined };
    if (contactHidden) {
      next.phone = patch.phone ?? '';
      next.email = patch.email ?? '';
    }
    onChange(next);
  };

  const validate = (): boolean => {
    const parsed = buildGuestSchema(isWalkIn).safeParse(value);
    const nextErrors: Partial<Record<GuestField, string>> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string' && !nextErrors[field as GuestField]) {
          nextErrors[field as GuestField] = issue.message;
        }
      }
    }
    if (phoneRequired && !value.guest_id && !value.phone.trim()) {
      nextErrors.phone = 'Enter a phone number for the organiser.';
    }
    setFieldErrors(nextErrors);
    let ok = Object.keys(nextErrors).length === 0;
    // A name typed in the search and never chosen is nobody: without this the booking is made with
    // no client on it, and the name staff typed is gone.
    const nobody = !value.guest_id && ![value.first_name, value.last_name, value.phone, value.email].some((v) => v.trim());
    if (ok && nobody && searchInput.trim().length >= MIN_SEARCH_LENGTH) {
      setSearchError('Choose a client from the list, add them as a new client, or clear this box.');
      searchRef.current?.focus();
      return false;
    }
    if (!ok) {
      // A picked client's line hides the field that needs attention, so open it.
      setEditingId(value.guest_id ?? null);
      const first = (['first_name', 'last_name', 'email', 'phone'] as const).find((field) => nextErrors[field]);
      if (first) focusField(first);
    }

    // At-home services need an address. Staff walk-ins keep it optional so an
    // in-person booking is never blocked (web parity with `addressSchemaFields`).
    if (collectClientAddress && !isWalkIn) {
      const nextAddrErrors: Partial<Record<AddressField, string>> = {};
      if (!value.address_line1?.trim()) nextAddrErrors.address_line1 = 'Address line 1 is required';
      if (!value.address_city?.trim()) nextAddrErrors.address_city = 'Town or city is required';
      if (!value.address_postcode?.trim()) nextAddrErrors.address_postcode = 'Postcode is required';
      setAddressErrors(nextAddrErrors);
      if (Object.keys(nextAddrErrors).length > 0) ok = false;
    } else {
      setAddressErrors({});
    }

    return ok;
  };
  useImperativeHandle(ref, () => ({ validate }));

  return (
    <View style={styles.container}>
      <Text variant="heading">{title}</Text>

      {source && onSourceChange ? (
        <View style={styles.sourceBlock}>
          <Text variant="label" tone="secondary">
            Booking type
          </Text>
          <Segmented
            options={[
              { value: 'phone', label: 'Phone' },
              { value: 'walk-in', label: 'Walk-in' },
            ]}
            value={source}
            onChange={onSourceChange}
          />
        </View>
      ) : null}

      {collapsed ? (
        <PickedClientCard
          name={[value.first_name, value.last_name].map((part) => part.trim()).filter(Boolean).join(' ')}
          contact={
            contactHidden ? null : [formatPhoneForDisplay(value.phone), value.email.trim()].filter(Boolean).join(' · ')
          }
          onChange={readOnlyContact ? undefined : clearPickedClient}
          onEdit={readOnlyContact ? undefined : () => setEditingId(value.guest_id ?? null)}
        />
      ) : null}

      {!readOnlyContact && !collapsed ? (
        <Input
          label="Find an existing client"
          optional
          placeholder={canSeeClientContact ? 'Search name or phone' : ROLES_COPY['search.names_only']}
          ref={searchRef}
          roomBelow={SEARCH_RESULTS_ROOM}
          error={searchError}
          value={searchInput}
          onChangeText={(text) => {
            setSearchInput(text);
            setSearchError(undefined);
          }}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="search"
        />
      ) : null}

      {/* Blocked from booking online (web 2026-11-19): staff may still book them. */}
      {value.guest_id ? <BlockedClientWarning guestId={value.guest_id} bookingVenueId={bookingVenueId} /> : null}

      {!readOnlyContact && !collapsed ? (
        <>
          {results.length > 0 ? (
            <View style={styles.results}>
              {results.map((guest) => (
                <Pressable
                  key={guest.id}
                  accessibilityRole="button"
                  onPress={() => pickGuest(guest)}
                  style={({ pressed }) => [
                    styles.resultRow,
                    { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
                  ]}>
                  <Text variant="bodyMedium" numberOfLines={1}>
                    {guestDisplayName(guest)}
                  </Text>
                  {guestMeta(guest, canSeeClientContact) ? (
                    <Text variant="caption" tone="muted" numberOfLines={1}>
                      {guestMeta(guest, canSeeClientContact)}
                    </Text>
                  ) : null}
                </Pressable>
              ))}
            </View>
          ) : debouncedSearch.length >= MIN_SEARCH_LENGTH && guestsQuery.isFetching ? (
            // Loading affordance — on a slow link the search would otherwise
            // appear to do nothing until results pop in. (results is empty here
            // because keepPreviousData has no prior page for a first search.)
            <View
              style={[styles.loadingRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
              accessibilityRole="progressbar"
              accessibilityLabel="Searching clients">
              <ActivityIndicator size="small" color={colors.brand} />
              <Text variant="caption" tone="muted">
                Searching…
              </Text>
            </View>
          ) : debouncedSearch.length >= MIN_SEARCH_LENGTH ? (
            <Text variant="caption" tone="muted">
              No matching clients.
            </Text>
          ) : null}

          {newClient && !(guestsQuery.isFetching && results.length === 0) ? (
            <Pressable
              accessibilityRole="button"
              onPress={addNewClient}
              testID="add-new-client"
              style={({ pressed }) => [
                styles.resultRow,
                styles.newClientRow,
                { borderColor: colors.brand, opacity: pressed ? 0.85 : 1 },
              ]}>
              <Text variant="bodyMedium" color={colors.brand}>
                {newClient.label}
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.divider}>
            <View style={[styles.line, { backgroundColor: colors.border }]} />
            <Text variant="caption" tone="muted">
              or enter details
            </Text>
            <View style={[styles.line, { backgroundColor: colors.border }]} />
          </View>
        </>
      ) : null}

      {collapsed ? null : (
        <>
          <View style={styles.nameRow}>
            <View style={styles.nameField}>
              <Input
                autoCapitalize="words"
                autoComplete="given-name"
                editable={!readOnlyContact}
                error={fieldErrors.first_name}
                label="First name"
                optional
                ref={firstNameRef}
                onChangeText={(first_name) => editContact({ first_name })}
                placeholder="First name"
                value={value.first_name}
              />
            </View>
            <View style={styles.nameField}>
              <Input
                autoCapitalize="words"
                autoComplete="family-name"
                editable={!readOnlyContact}
                error={fieldErrors.last_name}
                label="Surname"
                optional
                ref={surnameRef}
                onChangeText={(last_name) => editContact({ last_name })}
                placeholder="Surname"
                value={value.last_name}
              />
            </View>
          </View>
          {contactHidden ? (
            // A picked client's contacts, for someone who may not see them: the booking takes
            // the client's stored phone and email (sent as guest_id), so there is nothing to type.
            <>
              <HiddenContactField label="Email" />
              <HiddenContactField label="Phone" />
            </>
          ) : (
            <>
              <Input
                autoCapitalize="none"
                autoComplete="email"
                editable={!readOnlyContact}
                error={fieldErrors.email}
                helper="Without an email the client gets no confirmation."
                keyboardType="email-address"
                label="Email"
                optional
                onChangeText={(email) => editContact({ email })}
                ref={emailRef}
                placeholder="client@example.com"
                textContentType="emailAddress"
                value={value.email}
              />
              {/* Country code + national number, as the web's staff form (PhoneWithCountryField). */}
              <PhoneWithCountryField
                defaultCountry={phoneDefaultCountry}
                editable={!readOnlyContact}
                error={fieldErrors.phone}
                label="Phone"
                optional={!phoneRequired}
                onChange={(phone) => editContact({ phone })}
                inputRef={phoneRef}
                value={value.phone}
              />
            </>
          )}
        </>
      )}

      {collectClientAddress ? (
        <View style={styles.addressBlock}>
          <Text variant="label" tone="secondary">
            Service address
          </Text>
          <Text variant="caption" tone="muted">
            Where should the practitioner travel to for this appointment?
          </Text>
          <Input
            autoCapitalize="words"
            autoComplete="address-line1"
            error={addressErrors.address_line1}
            label="Address line 1"
            required={!isWalkIn}
            optional={isWalkIn}
            onChangeText={(address_line1) => onChange({ ...value, address_line1 })}
            placeholder="Street address"
            textContentType="streetAddressLine1"
            value={value.address_line1 ?? ''}
          />
          <Input
            autoCapitalize="words"
            autoComplete="address-line2"
            label="Address line 2"
            optional
            onChangeText={(address_line2) => onChange({ ...value, address_line2 })}
            placeholder="Flat, building (optional)"
            textContentType="streetAddressLine2"
            value={value.address_line2 ?? ''}
          />
          <View style={styles.nameRow}>
            <View style={styles.nameField}>
              <Input
                autoCapitalize="words"
                error={addressErrors.address_city}
                label="Town or city"
                required={!isWalkIn}
                optional={isWalkIn}
                onChangeText={(address_city) => onChange({ ...value, address_city })}
                placeholder="Town or city"
                textContentType="addressCity"
                value={value.address_city ?? ''}
              />
            </View>
            <View style={styles.nameField}>
              <Input
                autoCapitalize="characters"
                error={addressErrors.address_postcode}
                label="Postcode"
                required={!isWalkIn}
                optional={isWalkIn}
                onChangeText={(address_postcode) => onChange({ ...value, address_postcode })}
                placeholder="Postcode"
                textContentType="postalCode"
                value={value.address_postcode ?? ''}
              />
            </View>
          </View>
        </View>
      ) : null}

      <Input
        label="Comments or requests"
        optional
        placeholder="What the client asked for, such as access needs or preferences"
        value={value.special_requests ?? ''}
        onChangeText={(special_requests) =>
          onChange({ ...value, special_requests: special_requests || undefined })
        }
        autoCapitalize="sentences"
        // 1,000 like every create route and the web form (QA B-3, 2026-09-23).
        maxLength={1000}
        multiline
        numberOfLines={2}
      />

    </View>
  );
}

const styles = StyleSheet.create({
  blockedWarning: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  container: {
    gap: spacing.md,
  },
  sourceBlock: {
    gap: spacing.sm,
  },
  results: {
    gap: spacing.sm,
  },
  resultRow: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    gap: 2,
  },
  // The way on when the client is not on file: 44pt, like every result above it.
  newClientRow: {
    borderWidth: 1,
    minHeight: minTouchTarget,
    justifyContent: 'center',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  line: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  nameRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  nameField: {
    flex: 1,
  },
  addressBlock: {
    gap: spacing.md,
  },
});
