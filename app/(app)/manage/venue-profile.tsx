import { Image } from 'expo-image';
import { useLiveCollectiveSettings } from '@/lib/linked/useLiveCollectiveSettings';
import { collectiveSettingsCopy } from '@/lib/linked/collective-settings-copy';
import { SymbolView } from 'expo-symbols';
import { Stack, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { VenueLocationFields } from '@/components/manage/VenueLocationFields';
import { Button } from '@/components/ui/Button';
import { useJustSaved, useLeaveGuard } from '@/components/ui/DiscardGuard';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Screen } from '@/components/ui/Screen';
import { SearchBar } from '@/components/ui/SearchBar';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { ScreenWaiting } from '@/components/ui/ScreenWaiting';
import { StickySaveBar } from '@/components/ui/StickySaveBar';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { hapticSelect, hapticSuccess, hapticWarning } from '@/lib/haptics';
import { normalizePhone } from '@/lib/phone/normalize';
import { buildAddress, buildingNameField, parseAddress } from '@/lib/venue/addressFormat';
import { isValidWebsiteUrlInput } from '@/lib/validation/url';
import { isAppointmentPlanTier } from '@/lib/venue/venue-experience';
import {
  locationAddressProblem,
  normaliseAddressPublic,
  normaliseLocationMode,
  requiredAddressFields,
  type LocationMode,
} from '@/lib/venue/location-mode';
import { useUpdateVenue } from '@/lib/queries/useVenueSettings';
import { useSlugAvailable } from '@/lib/queries/useSlugAvailable';
import {
  pickVenueImage,
  useUploadVenueLogo,
  useUploadVenueCover,
} from '@/lib/queries/useVenueImageUpload';
import { useVenueContext } from '@/providers/VenueProvider';
import { minTouchTarget, radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

// ------------------------------------------------------------------
// Slug availability hint
// ------------------------------------------------------------------
type SlugHint = 'idle' | 'checking' | 'current' | 'available' | 'taken' | 'invalid';

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------
const SLUG_RE = /^[a-z0-9-]+$/;

/** The website field's message, from the local check or the server's refusal. */
const WEBSITE_ERROR_MESSAGE = 'Enter a valid web address (e.g. example.com or https://example.com).';
/** Said beside Save when a field further up the form has its own message. */
const FIX_FIELD_MESSAGE = 'Something above needs fixing. Look for the message in red.';
/** PATCH /api/venue's 400 for a website it cannot use (web `src/app/api/venue/route.ts`). */
const SERVER_INVALID_WEBSITE = 'Invalid website URL';

/** Web Profile-tab hand-offs (tools that still live on the web dashboard). */
/** The in-app data import wizard (web parity with `/dashboard/import`). */

/**
 * Curated IANA zones — the fallback when `Intl.supportedValuesOf('timeZone')`
 * is unavailable (older engines). UK/Ireland first (the app's primary market),
 * then the rest of the common world zones.
 */
const CURATED_TIMEZONES = [
  'Europe/London',
  'Europe/Dublin',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Amsterdam',
  'Europe/Lisbon',
  'Europe/Brussels',
  'Europe/Zurich',
  'Europe/Athens',
  'Europe/Istanbul',
  'Europe/Moscow',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland',
] as const;

/** All IANA zones the picker offers (engine list when available, else curated). */
const IANA_TIMEZONES: string[] = (() => {
  const supported = (
    Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  ).supportedValuesOf?.('timeZone');
  const list = supported && supported.length > 0 ? supported : [...CURATED_TIMEZONES];
  // The engine's list leaves out UTC, which is a valid stored value (web
  // `iana-time-zone.ts` adds it the same way); without it a UTC venue could not
  // save its profile at all.
  return [...new Set([...list, 'UTC'])].sort((a, b) => a.localeCompare(b));
})();

/** Fast membership check used to validate the saved value. */
const IANA_TIMEZONE_SET = new Set(IANA_TIMEZONES);

/**
 * A zone the device can actually use. The list above is only the picker's; when
 * the engine gives no list (the 28-zone fallback), a valid saved zone outside it
 * must still save, so the zone is tried directly (web does the same).
 */
function isUsableTimeZone(tz: string): boolean {
  if (IANA_TIMEZONE_SET.has(tz)) return true;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Price band options — matches the web Profile tab select (£/££/£££, empty = not set). */
const PRICE_BANDS = [
  { value: '', label: 'Not set' },
  { value: '£', label: '£' },
  { value: '££', label: '££' },
  { value: '£££', label: '£££' },
] as const;

type PriceBand = (typeof PRICE_BANDS)[number]['value'];

/** The separate email for guests, or blank when guests use the main one. */
function separateGuestEmail(venue: { email?: string | null; reply_to_email?: string | null }): string {
  const guest = (venue.reply_to_email ?? '').trim();
  return guest && guest.toLowerCase() !== (venue.email ?? '').trim().toLowerCase() ? guest : '';
}

function buildPayloadFingerprint(fields: {
  name: string;
  addrName: string;
  addrStreet: string;
  addrTown: string;
  addrPostcode: string;
  phone: string;
  email: string;
  guestEmail: string;
  website: string;
  slug: string;
  timezone: string;
  noShowGrace: string;
  cuisineType: string;
  priceBand: string;
  kitchenEmail: string;
  locationMode: LocationMode;
  townOnly: boolean;
}): string {
  return JSON.stringify({
    location_mode: fields.locationMode,
    address_public: fields.townOnly ? 'town' : 'full',
    name: fields.name.trim(),
    address: buildAddress({
      name: fields.addrName.trim(),
      street: fields.addrStreet.trim(),
      town: fields.addrTown.trim(),
      postcode: fields.addrPostcode.trim(),
    }),
    // Normalise so a freshly-normalised edited value compares equal to the stored
    // (already-E.164) value and the dirty check doesn't flag a phantom change.
    phone: normalizePhone(fields.phone),
    email: fields.email.trim(),
    guest_email: fields.guestEmail.trim(),
    website_url: fields.website.trim(),
    slug: fields.slug.trim().toLowerCase(),
    timezone: fields.timezone.trim(),
    no_show_grace_minutes: parseInt(fields.noShowGrace, 10) || 15,
    cuisine_type: fields.cuisineType.trim(),
    price_band: fields.priceBand,
    kitchen_email: fields.kitchenEmail.trim(),
  });
}

/** Venue profile & contact details — full parity with web Settings → Profile tab (admin). */
export default function VenueProfileScreen() {
  const { venue, isLoading, isError, refetch: refetchVenue } = useVenueContext();
  const router = useRouter();
  const update = useUpdateVenue();
  const uploadLogo = useUploadVenueLogo();
  const uploadCover = useUploadVenueCover();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // A live collective shares one timezone, and the host's contact details show on its page (web
  // collective booking settings plan §7.7): said here rather than after a refused save.
  const liveCollective = useLiveCollectiveSettings();

  const isAdmin = venue?.current_user_role === 'admin';
  // FR-4 needs a web from 2 Dec 2026, whose GET /api/venue carries `location_mode`; an older one
  // would ignore the choice, so the fields are not offered and the address saves as before.
  const locationSupported = Boolean(venue && 'location_mode' in venue);
  const isAppointments = isAppointmentPlanTier(venue?.pricing_tier);

  // ------------------------------------------------------------------
  // Form state
  // ------------------------------------------------------------------
  const [seeded, setSeeded] = useState(false);
  const [name, setName] = useState('');
  const [addrName, setAddrName] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrTown, setAddrTown] = useState('');
  const [addrPostcode, setAddrPostcode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestEmailError, setGuestEmailError] = useState<string | null>(null);
  const [website, setWebsite] = useState('');
  const [slug, setSlug] = useState('');
  const [timezone, setTimezone] = useState('');
  const [noShowGrace, setNoShowGrace] = useState('');
  // Restaurant-only fields (hidden on appointments plans — web parity)
  const [cuisineType, setCuisineType] = useState('');
  const [priceBand, setPriceBand] = useState('');
  const [kitchenEmail, setKitchenEmail] = useState('');
  // Where the business sees clients, and whether the public sees only its town (FR-4).
  const [locationMode, setLocationMode] = useState<LocationMode>('premises');
  const [townOnly, setTownOnly] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);

  // ------------------------------------------------------------------
  // Validation errors
  // ------------------------------------------------------------------
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [websiteError, setWebsiteError] = useState<string | null>(null);
  const [noShowError, setNoShowError] = useState<string | null>(null);
  const [slugFieldError, setSlugFieldError] = useState<string | null>(null);
  const [kitchenEmailError, setKitchenEmailError] = useState<string | null>(null);
  const [timezoneError, setTimezoneError] = useState<string | null>(null);

  // Timezone picker (searchable Sheet of IANA zones — replaces free text).
  const [tzPickerOpen, setTzPickerOpen] = useState(false);
  const [tzQuery, setTzQuery] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Inline feedback for logo/cover uploads (Alert.alert is a no-op on web)
  const [brandingFeedback, setBrandingFeedback] = useState<{
    tone: 'success' | 'danger';
    text: string;
  } | null>(null);

  // ------------------------------------------------------------------
  // Slug availability
  // ------------------------------------------------------------------
  const [debouncedSlug, setDebouncedSlug] = useState<string | null>(null);
  const [slugHint, setSlugHint] = useState<SlugHint>('idle');

  const slugAvailResult = useSlugAvailable(
    slugHint === 'checking' ? debouncedSlug : null,
  );

  // Derived fingerprint for dirty check
  const currentFingerprint = venue
    ? buildPayloadFingerprint({
        name: venue.name ?? '',
        addrName: buildingNameField(venue.address, venue.name),
        addrStreet: parseAddress(venue.address).street,
        addrTown: parseAddress(venue.address).town,
        addrPostcode: parseAddress(venue.address).postcode,
        phone: venue.phone ?? '',
        email: venue.email ?? '',
        guestEmail: separateGuestEmail(venue),
        website: venue.website_url ?? '',
        slug: venue.slug ?? '',
        timezone: venue.timezone ?? '',
        noShowGrace: String((venue as VenueBootstrapExtended).no_show_grace_minutes ?? 15),
        cuisineType: (venue as VenueBootstrapExtended).cuisine_type ?? '',
        priceBand: (venue as VenueBootstrapExtended).price_band ?? '',
        kitchenEmail: (venue as VenueBootstrapExtended).kitchen_email ?? '',
        locationMode: normaliseLocationMode((venue as VenueBootstrapExtended).location_mode),
        townOnly: normaliseAddressPublic((venue as VenueBootstrapExtended).address_public) === 'town',
      })
    : null;

  const editedFingerprint = venue
    ? buildPayloadFingerprint({
        name,
        addrName,
        addrStreet,
        addrTown,
        addrPostcode,
        phone,
        email,
        guestEmail,
        website,
        slug,
        timezone,
        noShowGrace,
        cuisineType,
        priceBand,
        kitchenEmail,
        locationMode,
        townOnly,
      })
    : null;

  const hasChanges = Boolean(
    currentFingerprint && editedFingerprint && currentFingerprint !== editedFingerprint,
  );
  const [justSaved, markSaved] = useJustSaved(editedFingerprint ?? '');
  const leaveGuard = useLeaveGuard({ dirty: Boolean(isAdmin) && seeded && hasChanges && !justSaved });
  /** The Save bar's height, so the last fields stay clear of it while it shows. */
  const [barHeight, setBarHeight] = useState(0);

  // ------------------------------------------------------------------
  // Seed from venue once loaded
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!venue || seeded) return;
    const parsed = parseAddress(venue.address);
    const ext = venue as VenueBootstrapExtended;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(venue.name ?? '');
     
    setAddrName(buildingNameField(venue.address, venue.name));
     
    setAddrStreet(parsed.street);
     
    setAddrTown(parsed.town);
     
    setAddrPostcode(parsed.postcode);
     
    setPhone(venue.phone ?? '');
     
    setEmail(venue.email ?? '');
    setGuestEmail(separateGuestEmail(venue));
     
    setWebsite(venue.website_url ?? '');
     
    setSlug(venue.slug ?? '');
     
    setTimezone(venue.timezone ?? 'Europe/London');

    setNoShowGrace(String(ext.no_show_grace_minutes ?? 15));

    setCuisineType(ext.cuisine_type ?? '');

    setPriceBand(ext.price_band ?? '');

    setKitchenEmail(ext.kitchen_email ?? '');

    setLocationMode(normaliseLocationMode(ext.location_mode));
    setTownOnly(normaliseAddressPublic(ext.address_public) === 'town');

    setSeeded(true);
  }, [venue, seeded]);

  // ------------------------------------------------------------------
  // Slug debounce + availability check
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!venue || !isAdmin) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSlugHint('idle');
      return;
    }
    const norm = slug.trim().toLowerCase();
    const current = (venue.slug ?? '').trim().toLowerCase();

    if (!norm) {
       
      setSlugHint('idle');
       
      setDebouncedSlug(null);
      return;
    }
    if (!SLUG_RE.test(norm) || norm.length > 100) {
       
      setSlugHint('invalid');
       
      setDebouncedSlug(null);
      return;
    }
    if (norm === current) {
       
      setSlugHint('current');
       
      setDebouncedSlug(null);
      return;
    }
     
    setSlugHint('checking');
    const timer = setTimeout(() => {
      setDebouncedSlug(norm);
    }, 450);
    return () => clearTimeout(timer);
  }, [slug, venue, isAdmin]);

  useEffect(() => {
    if (slugHint !== 'checking') return;
    if (slugAvailResult.isSuccess) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSlugHint(slugAvailResult.data.available ? 'available' : 'taken');
    } else if (slugAvailResult.isError) {
       
      setSlugHint('idle');
    }
  }, [slugHint, slugAvailResult.isSuccess, slugAvailResult.isError, slugAvailResult.data]);

  // ------------------------------------------------------------------
  // Clear stale "Saved" after 2500 ms
  // ------------------------------------------------------------------
  useEffect(() => {
    if (savedAt === null) return;
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSavedAt(null), 2500);
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, [savedAt]);

  /*
    A blank building name is filled with the business name (web 2026-09-02,
    matching onboarding), so the stored address reads "Name, Street, Town,
    Postcode" and the booking page's map and directions link can find the
    business rather than a bare street. Only once there is a street: a venue
    with no address must not gain one of just its name.
  */
  function editedAddressParts() {
    return {
      name: addrName.trim() || (addrStreet.trim() ? name.trim() : ''),
      street: addrStreet.trim(),
      town: addrTown.trim(),
      postcode: addrPostcode.trim(),
    };
  }

  function addressChanged(): boolean {
    const parsedPrev = parseAddress(venue?.address ?? null);
    return buildAddress(editedAddressParts()) !== buildAddress(parsedPrev);
  }

  // ------------------------------------------------------------------
  // Client-side validation
  // ------------------------------------------------------------------
  function validate(): boolean {
    let ok = true;
    setNameError(null);
    setEmailError(null);
    setGuestEmailError(null);
    setWebsiteError(null);
    setNoShowError(null);
    setSlugFieldError(null);
    setKitchenEmailError(null);
    setTimezoneError(null);
    setAddressError(null);

    if (!name.trim()) {
      setNameError('Business name is required.');
      ok = false;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError('Enter a valid email address.');
      ok = false;
    }
    if (website.trim() && !isValidWebsiteUrlInput(website.trim())) {
      setWebsiteError(WEBSITE_ERROR_MESSAGE);
      ok = false;
    }
    const grace = parseInt(noShowGrace, 10);
    if (noShowGrace.trim() && (isNaN(grace) || grace < 10 || grace > 60)) {
      setNoShowError('Grace period must be between 10 and 60 minutes.');
      ok = false;
    }
    const slugNorm = slug.trim().toLowerCase();
    if (slugNorm && (!SLUG_RE.test(slugNorm) || slugNorm.length > 100)) {
      setSlugFieldError('Lowercase letters, numbers and hyphens only (max 100 characters).');
      ok = false;
    }
    if (slugHint === 'taken') {
      setSlugFieldError('This booking page address is already taken.');
      ok = false;
    }
    if (guestEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim())) {
      setGuestEmailError('Enter a valid email address.');
      ok = false;
    }
    if (kitchenEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(kitchenEmail.trim())) {
      setKitchenEmailError('Enter a valid email address.');
      ok = false;
    }
    const tz = timezone.trim();
    if (!tz || !isUsableTimeZone(tz)) {
      setTimezoneError('Choose a timezone from the list.');
      ok = false;
    }
    // The address each mode needs (web FR-4), checked when the address or the mode changes, as the
    // server does, so a business that never touches them is not stopped from saving its phone.
    if (venue && locationSupported && (addressChanged() || locationMode !== normaliseLocationMode((venue as VenueBootstrapExtended).location_mode))) {
      const problem = locationAddressProblem(locationMode, { street: addrStreet, town: addrTown, postcode: addrPostcode });
      if (problem) {
        setAddressError(problem);
        ok = false;
      }
    }
    return ok;
  }

  // ------------------------------------------------------------------
  // Save handler
  // ------------------------------------------------------------------
  async function handleSave() {
    if (!venue) return;
    setError(null);
    setSavedAt(null);
    if (!validate()) {
      hapticWarning();
      setError(FIX_FIELD_MESSAGE);
      return;
    }

    const prev = venue as VenueBootstrapExtended;

    // Diff-only PATCH body
    const patch: Record<string, unknown> = {};

    if (name.trim() !== (venue.name ?? '')) patch.name = name.trim();

    const parts = editedAddressParts();
    const modeChanged = locationMode !== normaliseLocationMode(prev.location_mode);
    if (addressChanged()) patch.address = buildAddress(parts);
    // FR-4: the mode, the town-only choice, and the address as its parts so the server checks
    // them against the mode. An older web ignores these three and saves `address` as before.
    if (modeChanged) patch.location_mode = locationMode;
    const addressPublic = townOnly ? 'town' : 'full';
    if (addressPublic !== normaliseAddressPublic(prev.address_public)) patch.address_public = addressPublic;
    if (locationSupported && (patch.address !== undefined || modeChanged)) {
      patch.location_mode = locationMode;
      patch.address_parts = parts;
    }

    const normalisedPhone = normalizePhone(phone);
    if (normalisedPhone !== (venue.phone ?? '')) patch.phone = normalisedPhone;
    if (email.trim() !== (venue.email ?? '')) patch.email = email.trim();
    if (guestEmail.trim() !== separateGuestEmail(venue)) patch.reply_to_email = guestEmail.trim();
    if (website.trim() !== (venue.website_url ?? '')) patch.website_url = website.trim();

    const slugNorm = slug.trim().toLowerCase();
    if (slugNorm !== (venue.slug ?? '').trim().toLowerCase()) patch.slug = slugNorm;

    if (timezone.trim() !== (venue.timezone ?? '')) patch.timezone = timezone.trim();

    const grace = parseInt(noShowGrace, 10);
    if (!isNaN(grace) && grace !== (prev.no_show_grace_minutes ?? 15)) {
      patch.no_show_grace_minutes = grace;
    }

    // Restaurant-only fields — only editable (and only sent) on non-appointments plans
    if (!isAppointments) {
      if (cuisineType.trim() !== (prev.cuisine_type ?? '')) patch.cuisine_type = cuisineType.trim();
      if (priceBand !== (prev.price_band ?? '')) patch.price_band = priceBand;
      if (kitchenEmail.trim() !== (prev.kitchen_email ?? '')) {
        patch.kitchen_email = kitchenEmail.trim();
      }
    }

    if (Object.keys(patch).length === 0) {
      // Nothing changed
      setSavedAt(Date.now());
      return;
    }

    try {
      await update.mutateAsync(patch as Parameters<typeof update.mutateAsync>[0]);
      hapticSuccess();
      markSaved();
      setSavedAt(Date.now());
    } catch (e) {
      hapticWarning();
      // A refusal that belongs to one field marks that field rather than the
      // foot of the form (web QA F-5, 2026-09-23: VenueProfileSection's
      // SERVER_ERROR_FIELDS).
      const serverError =
        e instanceof ApiError
          ? ((e.body as { error?: unknown } | undefined)?.error ?? e.message)
          : null;
      if (serverError === SERVER_INVALID_WEBSITE) {
        setWebsiteError(WEBSITE_ERROR_MESSAGE);
        setError(FIX_FIELD_MESSAGE);
        return;
      }
      if (typeof serverError === 'string' && /^Please enter .*(postcode|town)/.test(serverError)) {
        setAddressError(serverError);
        setError(FIX_FIELD_MESSAGE);
        return;
      }
      setError(e instanceof ApiError ? e.message : 'Could not save business details. Please try again.');
    }
  }

  // Timezone picker handlers.
  const openTzPicker = useCallback(() => {
    hapticSelect();
    setTzQuery('');
    setTzPickerOpen(true);
  }, []);

  const selectTimezone = useCallback((zone: string) => {
    hapticSelect();
    setTimezone(zone);
    setTimezoneError(null);
    setTzPickerOpen(false);
  }, []);

  // ------------------------------------------------------------------
  // Image upload handlers
  // ------------------------------------------------------------------
  const handleLogoUpload = useCallback(async () => {
    hapticSelect();
    setBrandingFeedback(null);
    const picked = await pickVenueImage();
    if (!picked) return;
    try {
      await uploadLogo.mutateAsync(picked);
      hapticSuccess();
      setBrandingFeedback({ tone: 'success', text: 'Logo updated.' });
    } catch (e) {
      hapticWarning();
      setBrandingFeedback({
        tone: 'danger',
        text: e instanceof ApiError ? e.message : 'Could not upload logo.',
      });
    }
  }, [uploadLogo]);

  const handleCoverUpload = useCallback(async () => {
    hapticSelect();
    setBrandingFeedback(null);
    const picked = await pickVenueImage();
    if (!picked) return;
    try {
      await uploadCover.mutateAsync(picked);
      hapticSuccess();
      setBrandingFeedback({ tone: 'success', text: 'Cover photo updated.' });
    } catch (e) {
      hapticWarning();
      setBrandingFeedback({
        tone: 'danger',
        text: e instanceof ApiError ? e.message : 'Could not upload cover photo.',
      });
    }
  }, [uploadCover]);

  // ------------------------------------------------------------------
  // Slug hint text
  // ------------------------------------------------------------------
  function slugHintText(): { text: string; tone: 'success' | 'danger' | 'muted' } | null {
    if (slugFieldError) return null; // shown as Input error
    switch (slugHint) {
      case 'checking':
        return { text: 'Checking availability…', tone: 'muted' };
      case 'current':
        return { text: 'This is your current booking page address.', tone: 'success' };
      case 'available':
        return { text: 'This address is available.', tone: 'success' };
      case 'taken':
        return { text: 'Already taken. Choose a different address.', tone: 'danger' };
      case 'invalid':
        return { text: 'Use lowercase letters, numbers and hyphens only.', tone: 'danger' };
      default:
        return null;
    }
  }

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------
  const header = <Stack.Screen options={{ headerShown: true, title: 'Business profile' }} />;

  if (isLoading || !venue || !seeded) {
    return (
      <Screen padded={false}>
        {header}
        <ScreenWaiting failed={!venue && isError} onRetry={() => void refetchVenue()} />
      </Screen>
    );
  }

  if (!isAdmin) {
    return (
      <Screen>
        {header}
        <ErrorState message="Business details can only be edited by admins." />
      </Screen>
    );
  }

  const isSaving = update.isPending;
  const ext = venue as VenueBootstrapExtended;
  const hintInfo = slugHintText();
  const required = requiredAddressFields(locationMode);

  return (
    <>
    {/* AP-9: Screen's own keyboard handling. KeyboardAvoidingView with 'height' does nothing on
        Android edge-to-edge (components/ui/Screen.tsx), which left fields under the keyboard. */}
    <Screen
      scroll
      keyboardAvoiding
      padded={false}
      bottomInset={false}
      contentContainerStyle={styles.content}
      contentBottomPadding={spacing['3xl'] + (hasChanges ? barHeight : insets.bottom)}
      showsVerticalScrollIndicator={false}
      footer={
        <StickySaveBar
          hasChanges={hasChanges}
          isSaving={isSaving}
          error={error}
          onSave={() => void handleSave()}
          onHeight={setBarHeight}
        />
      }>
      {header}
          {/* Business name */}
          <SectionHeader title="Business details" />

          <Input
            label="Business name *"
            value={name}
            onChangeText={(v) => { setName(v); setNameError(null); }}
            maxLength={200}
            autoCapitalize="words"
            error={nameError ?? undefined}
          />

          {/* Where clients are seen (FR-4), then the address that mode needs. */}
          {locationSupported ? (
            <VenueLocationFields
              mode={locationMode}
              onModeChange={(m) => { setLocationMode(m); setAddressError(null); }}
              townOnly={townOnly}
              onTownOnlyChange={setTownOnly}
            />
          ) : null}

          {/* Address — 4 structured fields */}
          <View style={[styles.fieldset, { borderLeftColor: colors.border }]}>
            <Text variant="label" tone="secondary">
              {locationMode === 'online' ? 'Address (optional)' : locationMode === 'mobile' ? 'The area you work in' : 'Address'}
            </Text>
            <Input
              label="Building / business name"
              value={addrName}
              onChangeText={setAddrName}
              maxLength={200}
              placeholder="e.g. The Old Mill"
              autoCapitalize="words"
            />
            <Input
              label={required.street ? 'Street *' : 'Street'}
              value={addrStreet}
              onChangeText={(v) => { setAddrStreet(v); setAddressError(null); }}
              maxLength={200}
              placeholder="e.g. 12 Main Street"
              autoCapitalize="words"
            />
            <Input
              label={required.town ? 'Town / city *' : 'Town / city'}
              value={addrTown}
              onChangeText={(v) => { setAddrTown(v); setAddressError(null); }}
              maxLength={100}
              placeholder="e.g. Belfast"
              autoCapitalize="words"
            />
            <Input
              label={required.postcode ? 'Postcode *' : 'Postcode'}
              value={addrPostcode}
              onChangeText={(v) => { setAddrPostcode(v); setAddressError(null); }}
              maxLength={20}
              placeholder="e.g. BT1 1AA"
              autoCapitalize="characters"
              error={addressError ?? undefined}
            />
          </View>

          {/* Contact */}
          <SectionHeader title="Contact" />
          {liveCollective?.collective.is_host ? (
            <Text variant="caption" tone="muted">
              {collectiveSettingsCopy.hostProfile(liveCollective.params)}
            </Text>
          ) : null}

          <PhoneInput
            label="Phone"
            value={phone}
            onChangeText={setPhone}
            placeholder="+44 7700 900123"
            helper="Include the country code to ensure the number is valid (e.g. +44 for UK)."
            optional
          />
          <Input
            label="Email"
            value={email}
            onChangeText={(v) => { setEmail(v); setEmailError(null); }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={255}
            helper={guestEmail.trim() ? 'Your booking alerts come to this address.' : 'Client replies to your emails, and your booking alerts, come to this address.'}
            error={emailError ?? undefined}
          />
          <Input
            label="Email for clients (optional)"
            value={guestEmail}
            onChangeText={(v) => { setGuestEmail(v); setGuestEmailError(null); }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={255}
            helper="Shown on your booking page if you switch it on, and client replies come here too. Leave blank to use the email above."
            error={guestEmailError ?? undefined}
          />
          <Input
            label="Business website"
            value={website}
            onChangeText={(v) => { setWebsite(v); setWebsiteError(null); }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            maxLength={2000}
            placeholder="example.com or https://example.com"
            helper="You can enter a domain without https://; we save a secure link."
            error={websiteError ?? undefined}
          />

          {/* Booking page address (slug) */}
          <SectionHeader title="Booking page" />

          <View>
            <Input
              label="Booking page address"
              value={slug}
              onChangeText={(v) => {
                setSlug(v.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
                setSlugFieldError(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={100}
              placeholder="my-venue"
              helper={undefined}
              error={slugFieldError ?? undefined}
            />
            {/* Prefix label */}
            <Text variant="caption" tone="muted" style={styles.slugPrefix}>
              Public URL: /book/{slug.trim().toLowerCase() || 'my-venue'}
            </Text>
            {hintInfo ? (
              <Text variant="caption" tone={hintInfo.tone}>
                {hintInfo.text}
              </Text>
            ) : null}
          </View>

          {/* Restaurant details — web parity: hidden for appointments plans */}
          {!isAppointments ? (
            <>
              <SectionHeader title="Restaurant details" />

              <Input
                label="Cuisine type"
                value={cuisineType}
                onChangeText={setCuisineType}
                maxLength={100}
                placeholder="e.g. Style or category"
                autoCapitalize="words"
              />

              <View style={styles.priceBandGroup}>
                <Text variant="label" tone="secondary">Price band</Text>
                <Segmented
                  options={[...PRICE_BANDS]}
                  value={(PRICE_BANDS.some((b) => b.value === priceBand) ? priceBand : '') as PriceBand}
                  onChange={(v) => setPriceBand(v)}
                />
                <Text variant="caption" tone="muted">
                  £ budget · ££ mid-range · £££ fine dining
                </Text>
              </View>

              <Input
                label="Kitchen email"
                value={kitchenEmail}
                onChangeText={(v) => { setKitchenEmail(v); setKitchenEmailError(null); }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={255}
                placeholder="kitchen@venue.com"
                helper="Receives the daily dietary digest email."
                error={kitchenEmailError ?? undefined}
              />
            </>
          ) : null}

          {/* Operational settings */}
          <SectionHeader title="Operational settings" />

          <Input
            label={`No-show grace period for ${isAppointments ? 'appointments' : 'reservations'} (minutes)`}
            value={noShowGrace}
            onChangeText={(v) => { setNoShowGrace(v.replace(/[^0-9]/g, '')); setNoShowError(null); }}
            keyboardType="number-pad"
            maxLength={3}
            placeholder="15"
            helper="How long after the scheduled time before staff can mark no-show (10–60 min)."
            error={noShowError ?? undefined}
          />

          <View style={styles.tzField}>
            <Text variant="label" tone="secondary">
              Timezone
            </Text>
            <Pressable
              onPress={openTzPicker}
              disabled={Boolean(liveCollective)}
              accessibilityRole="button"
              accessibilityLabel={`Timezone, ${timezone || 'not set'}. Tap to change.`}
              style={[
                styles.tzTrigger,
                {
                  backgroundColor: colors.surface,
                  borderColor: timezoneError ? colors.danger : colors.border,
                },
              ]}>
              <Text
                variant="body"
                color={timezone ? colors.text : colors.textMuted}
                style={styles.tzTriggerText}
                numberOfLines={1}>
                {timezone || 'Choose a timezone'}
              </Text>
              <SymbolView
                name={{ ios: 'chevron.up.chevron.down', android: 'unfold_more', web: 'unfold_more' }}
                tintColor={colors.textMuted}
                size={16}
              />
            </Pressable>
            {timezoneError ? (
              <Text variant="caption" tone="danger">
                {timezoneError}
              </Text>
            ) : liveCollective ? (
              <Text variant="caption" tone="muted">
                {collectiveSettingsCopy.timezoneLocked(liveCollective.params)}
              </Text>
            ) : (
              <Text variant="caption" tone="muted">
                IANA timezone (e.g. Europe/London, America/New_York). Controls appointment slot
                times.
              </Text>
            )}
          </View>

          {/* Images section */}
          <SectionHeader title="Branding" />

          <ImageUploadRow
            label="Business logo"
            imageUrl={ext.logo_url ?? null}
            onPress={() => void handleLogoUpload()}
            loading={uploadLogo.isPending}
            colors={colors}
          />
          <ImageUploadRow
            label="Cover photo"
            imageUrl={ext.cover_photo_url ?? null}
            onPress={() => void handleCoverUpload()}
            loading={uploadCover.isPending}
            colors={colors}
          />

          {brandingFeedback ? (
            <Text variant="bodySmall" tone={brandingFeedback.tone}>
              {brandingFeedback.text}
            </Text>
          ) : null}

          <Button
            label="Edit booking page branding"
            variant="secondary"
            onPress={() => router.push('/manage/booking-page' as Href)}
          />
          <Text variant="caption" tone="muted" style={styles.webLink}>
            Brand colours, fonts, announcement, social links and public tabs.
          </Text>

          {/* Import moved to its own place, More then Import, as on web Settings, Import (16 Dec 2026). */}

          {/* Feedback: a failed save is said in the Save bar, beside the button. */}
          {savedAt !== null ? (
            <Text variant="bodySmall" tone="success">
              Saved.
            </Text>
          ) : null}

    </Screen>

    <TimezonePickerSheet
      visible={tzPickerOpen}
      current={timezone}
      query={tzQuery}
      onQueryChange={setTzQuery}
      onSelect={selectTimezone}
      onClose={() => setTzPickerOpen(false)}
    />
    {leaveGuard.dialog}
    </>
  );
}

// ------------------------------------------------------------------
// Sub-components
// ------------------------------------------------------------------

function SectionHeader({ title }: { title: string }) {
  return (
    <Text variant="subheading" style={styles.sectionHeader}>
      {title}
    </Text>
  );
}

interface TimezonePickerSheetProps {
  visible: boolean;
  current: string;
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (zone: string) => void;
  onClose: () => void;
}

/** Searchable IANA timezone picker — replaces the old free-text field. */
function TimezonePickerSheet({
  visible,
  current,
  query,
  onQueryChange,
  onSelect,
  onClose,
}: TimezonePickerSheetProps) {
  const { colors } = useTheme();

  // Always offer the current value even if the engine list omits it (legacy).
  const base =
    current && !IANA_TIMEZONE_SET.has(current)
      ? [current, ...IANA_TIMEZONES]
      : IANA_TIMEZONES;
  const q = query.trim().toLowerCase();
  const matches = q
    ? base.filter((z) => z.toLowerCase().includes(q))
    : base;

  return (
    <Sheet visible={visible} onClose={onClose} maxHeight="80%">
      <Text variant="subheading">Timezone</Text>
      <SearchBar
        value={query}
        onChangeText={onQueryChange}
        placeholder="Search zones (e.g. London, New_York)"
        autoFocus
      />
      {/* FlatList (not a ScrollView+map): the IANA list is ~600 rows, so
          virtualizing keeps the picker from mounting every row on open. */}
      <FlatList
        style={styles.tzList}
        data={matches}
        keyExtractor={(zone) => zone}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          <Text variant="bodySmall" tone="muted" style={styles.tzEmpty}>
            No matching timezones.
          </Text>
        }
        renderItem={({ item: zone }) => {
          const selected = zone === current;
          return (
            <Pressable
              onPress={() => onSelect(zone)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={zone}
              style={({ pressed }) => [
                styles.tzRow,
                { borderBottomColor: colors.border },
                pressed && { backgroundColor: colors.surface },
              ]}>
              <Text
                variant="body"
                color={selected ? colors.brand : colors.text}
                style={styles.tzRowText}
                numberOfLines={1}>
                {zone}
              </Text>
              {selected ? (
                <SymbolView
                  name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                  tintColor={colors.brand}
                  size={16}
                />
              ) : null}
            </Pressable>
          );
        }}
      />
    </Sheet>
  );
}

interface ImageUploadRowProps {
  label: string;
  imageUrl: string | null;
  onPress: () => void;
  loading: boolean;
  colors: ReturnType<typeof useTheme>['colors'];
}

function ImageUploadRow({ label, imageUrl, onPress, loading, colors }: ImageUploadRowProps) {
  return (
    <View style={styles.imageRow}>
      <View style={styles.imageRowLeft}>
        {imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            style={[styles.imageThumbnail, { backgroundColor: colors.surface }]}
            contentFit="cover"
          />
        ) : (
          <View style={[styles.imageThumbnail, styles.imagePlaceholder, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text variant="caption" tone="muted">None</Text>
          </View>
        )}
        <Text variant="bodySmall">{label}</Text>
      </View>
      <Button
        label={loading ? 'Uploading…' : 'Change'}
        variant="secondary"
        loading={loading}
        disabled={loading}
        onPress={onPress}
      />
    </View>
  );
}

// ------------------------------------------------------------------
// Extended type — VenueBootstrap doesn't declare these optional fields yet;
// we cast to this to read them safely from the GET /api/venue payload.
// (Fields needed added to types/venue.ts — reported as sharedChangeRequest.)
// ------------------------------------------------------------------
interface VenueBootstrapExtended {
  /** FR-4 (web 2 Dec 2026); absent on an older web, which reads as at premises, full address. */
  location_mode?: string | null;
  address_public?: string | null;
  no_show_grace_minutes?: number | null;
  logo_url?: string | null;
  cover_photo_url?: string | null;
  cuisine_type?: string | null;
  price_band?: string | null;
  kitchen_email?: string | null;
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.base,
    gap: spacing.md,
    // The bottom padding is `contentBottomPadding` on the Screen (it moves with the Save bar).
  },
  fieldset: {
    gap: spacing.md,
    // Visual grouping — slight indent
    paddingLeft: spacing.sm,
    borderLeftWidth: 2,
  },
  sectionHeader: {
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  slugPrefix: {
    marginTop: spacing.xs,
  },
  priceBandGroup: {
    gap: spacing.xs,
  },
  imageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
  },
  imageRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  imageThumbnail: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
  },
  imagePlaceholder: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webLink: {
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  tzField: {
    gap: spacing.sm,
  },
  tzTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: minTouchTarget,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  tzTriggerText: {
    flex: 1,
    minWidth: 0,
  },
  tzList: {
    maxHeight: 360,
  },
  tzEmpty: {
    paddingVertical: spacing.lg,
    textAlign: 'center',
  },
  tzRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: minTouchTarget,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tzRowText: {
    flex: 1,
    minWidth: 0,
  },
});
