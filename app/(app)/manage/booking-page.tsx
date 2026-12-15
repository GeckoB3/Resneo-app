import * as Clipboard from 'expo-clipboard';
import { collectiveSettingsCopy, ownPageStatusLine } from '@/lib/linked/collective-settings-copy';
import { Image } from 'expo-image';
import { useFocusEffect, Stack, useRouter, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { BookingPagePreview } from '@/components/bookingPage/BookingPagePreview';
import { ColourField } from '@/components/bookingPage/ColourField';
import { CoverThumb } from '@/components/bookingPage/CoverThumb';
import { CoverCropperSheet } from '@/components/bookingPage/CoverCropperSheet';
import { EmbedAndQrSection, type EmbedAccentField } from '@/components/bookingPage/EmbedAndQrSection';
import { GalleryEditorSheet } from '@/components/bookingPage/GalleryEditorSheet';
import { LogoFramingSheet } from '@/components/bookingPage/LogoFramingSheet';
import { MarketplaceSection } from '@/components/bookingPage/MarketplaceSection';
import { ServicePhotosSheet } from '@/components/bookingPage/ServicePhotosSheet';
import { TeamProfilesSheet } from '@/components/bookingPage/TeamProfilesSheet';
import { CombinedPageScopeContent } from '@/components/linked/CombinedPageScopeContent';
import { CombinedPageScopeSwitch, type BookingPageScope } from '@/components/linked/CombinedPageScopeSwitch';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Segmented } from '@/components/ui/Segmented';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { reportActivationEvent } from '@/lib/metrics/reportActivationEvent';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { SHARE_FAILED_MESSAGE, shareBookingLink } from '@/lib/share/share-booking-link';
import {
  collectiveEmbedOptions,
  combinedScopeEmbedTarget,
  settingsCollectiveNote,
} from '@/lib/linked/collective-page';
import { resolveServicesLayout, type ServicesLayout } from '@/lib/booking/service-categories';
import {
  BOOKING_ABOUT_MAX,
  BOOKING_ANNOUNCEMENT_MAX,
  BOOKING_FONT_PRESETS,
  BOOKING_SOCIAL_MAX,
  BOOKING_THEME_PRESETS,
  isBookingFontPreset,
  normalizeHexColor,
  primaryNeedsDarkText,
  type BookingFontPreset,
  type BookingPageConfig,
  type BookingPageCoverCropBox,
  type BookingPageImageFraming,
  type BookingTeamProfile,
} from '@/lib/booking/bookingPageConfig';
import { normalizeEmbedAccentHex } from '@/lib/embed/embedSnippet';
import { webOrigin } from '@/lib/web/web-origin';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { useUpdateBookingPageConfig } from '@/lib/queries/useBookingPage';
import { useCollectives } from '@/lib/queries/useCollectives';
import { useManagedServices } from '@/lib/queries/useServicesManage';
import { useSlugAvailable } from '@/lib/queries/useSlugAvailable';
import {
  pickVenueImage,
  useUploadVenueCover,
  useUploadVenueLogo,
} from '@/lib/queries/useVenueImageUpload';
import { ContactDetailsSection } from '@/components/manage/ContactDetailsSection';
import { resolveContactDisplay, venuePublicEmail, type ContactDisplay } from '@/lib/booking/contactDisplay';
import { useUpdateVenue } from '@/lib/queries/useVenueSettings';
import { useToast } from '@/providers/ToastProvider';
import { useVenueContext } from '@/providers/VenueProvider';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';

/** Quick-pick colour swatches for the brand hex input. */
const COLOUR_SWATCHES = [
  '#003b6f', '#0e7490', '#14532d', '#6b21a8', '#9f1239',
  '#1f2937', '#b45309', '#0f766e', '#4338ca', '#be123c',
];

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/** Assemble the editor-owned `booking_page_config` keys from raw field values.
 *  Excludes the sheet-managed keys (gallery / service_photos / team_profiles),
 *  which save themselves and are preserved by the server's key-by-key merge. */
function assembleConfig(raw: {
  primary: string;
  brandEmails: boolean;
  fontPreset: BookingFontPreset | null;
  announcement: string;
  about: string;
  instagram: string;
  facebook: string;
  tiktok: string;
  x: string;
  showServices: boolean;
  showTeam: boolean;
  showAbout: boolean;
  servicesLayout: ServicesLayout;
  coverFullWidth: boolean;
  logoCrop: BookingPageImageFraming | null;
  coverCropBox: BookingPageCoverCropBox | null;
  contactDisplay: ContactDisplay;
}): BookingPageConfig {
  return {
    brand_primary: normalizeHexColor(raw.primary),
    // Only meaningful with a brand colour; the server keeps `true` and drops
    // false, so an unset switch round-trips as absent.
    brand_emails: raw.brandEmails,
    // 'default' (Clean/Inter) is the implicit default — send null so it round-trips
    // identically to an absent value (the server doesn't store 'default').
    font_preset: raw.fontPreset && raw.fontPreset !== 'default' ? raw.fontPreset : null,
    announcement: raw.announcement.trim() || null,
    about: raw.about.trim() || null,
    social_links: {
      instagram: raw.instagram.trim() || null,
      facebook: raw.facebook.trim() || null,
      tiktok: raw.tiktok.trim() || null,
      x: raw.x.trim() || null,
    },
    show_services_tab: raw.showServices,
    show_team_tab: raw.showTeam,
    show_about_tab: raw.showAbout,
    // Meaningful only once the venue has categories; the server stores the
    // non-default value and drops 'sections', so this round-trips as absent.
    services_layout: raw.servicesLayout,
    cover_full_width: raw.coverFullWidth,
    logo_crop: raw.logoCrop,
    cover_crop_box: raw.coverCropBox,
    contact_display: raw.contactDisplay,
  };
}

/** The editor-owned config JSON for a stored `booking_page_config` (the autosave baseline). */
function configJsonFromStored(cfg: BookingPageConfig): string {
  return JSON.stringify(
    assembleConfig({
      primary: cfg.brand_primary ?? '',
      brandEmails: cfg.brand_emails === true,
      fontPreset: isBookingFontPreset(cfg.font_preset) ? cfg.font_preset : null,
      announcement: cfg.announcement ?? '',
      about: cfg.about ?? '',
      instagram: cfg.social_links?.instagram ?? '',
      facebook: cfg.social_links?.facebook ?? '',
      tiktok: cfg.social_links?.tiktok ?? '',
      x: cfg.social_links?.x ?? '',
      showServices: cfg.show_services_tab === true,
      showTeam: cfg.show_team_tab === true,
      showAbout: cfg.show_about_tab === true,
      servicesLayout: resolveServicesLayout(cfg),
      coverFullWidth: cfg.cover_full_width === true,
      logoCrop: cfg.logo_crop ?? null,
      coverCropBox: cfg.cover_crop_box ?? null,
      contactDisplay: resolveContactDisplay(cfg),
    }),
  );
}

/**
 * Public booking-page editor (admin only). Edits the venue `booking_page_config`
 * (brand colours, font, announcement, about, socials, tab visibility, logo/cover
 * framing) plus the logo + cover images. A **live preview** at the top reflects
 * changes instantly; branding/content **autosaves** (debounced) — image uploads,
 * crops and the gallery/service/team editors persist immediately. Full parity
 * with the web `BookingPageEditor`.
 */
export default function BookingPageScreen() {
  const { colors } = useTheme();
  const toast = useToast();
  // The layout control only means something once the venue has categories.
  const venueHasCategories = (useManagedServices().data?.categories?.length ?? 0) > 0;
  const router = useRouter();
  const { venue, isLoading } = useVenueContext();
  const isAdmin = venue?.current_user_role === 'admin';

  // A live venue collective this venue belongs to: the screen then opens on
  // the COMBINED page, the one the venue's guests actually book on, with a
  // switch to this venue's own page (web settings-booking-page-collective-scope
  // plan, 2026-09-09). Not remembered: the Booking page screen means the page
  // guests book on.
  const collectivesQuery = useCollectives({ enabled: isAdmin });
  const collectiveNote = useMemo(
    () => settingsCollectiveNote(collectivesQuery.data?.collectives ?? [], venue?.id),
    [collectivesQuery.data?.collectives, venue?.id],
  );
  // What this venue's own page does while it is in the collective (web §6.9, collective booking
  // settings plan §7.6), and the name guests see on the collective page.
  const ownPage = collectivesQuery.data?.own_page ?? null;
  const collectivePublicName =
    (collectivesQuery.data?.collectives ?? []).find((c) => c.id === collectiveNote?.id)?.publicName ??
    collectiveNote?.name ??
    '';
  const ownPageParams = collectiveNote
    ? { collective: collectiveNote.name, page: collectivePublicName, host: collectiveNote.hostVenueName }
    : null;
  const ownPageStatus =
    collectiveNote && ownPage && ownPageParams ? ownPageStatusLine(ownPage, ownPageParams) : null;
  // The own scope shows only while the own page still takes bookings (classes or events the
  // collective does not list, or the collective page not live yet), so its note says which.
  const ownScopeNote = ownPageParams
    ? ownPage?.status === 'partial' && ownPage.still_shows
      ? `${collectiveSettingsCopy.ownPartial({ ...ownPageParams, list: ownPage.still_shows })} ${
          collectiveNote?.isHost ? collectiveSettingsCopy.peopleHost(ownPageParams) : collectiveSettingsCopy.peopleMember(ownPageParams)
        }`
      : `These settings shape your own booking page at /book/${venue?.slug ?? ''}, which clients can still open.`
    : null;
  const [scope, setScope] = useState<BookingPageScope>('combined');
  // What the own page does depends on things set on other screens (an online shop or voucher page,
  // the collective's catalogue), so read it again whenever this screen comes back into view.
  const refetchCollectives = collectivesQuery.refetch;
  useFocusEffect(
    useCallback(() => {
      if (isAdmin) void refetchCollectives();
    }, [isAdmin, refetchCollectives]),
  );
  // Every booking link of the own page goes to the collective page (web `ownPageHandsOverFully`):
  // the own page takes no bookings, so the screen shows the combined page only, with what still
  // counts of the own page under "Still yours to set" (web, review 14 Dec 2026). While its own shop
  // or voucher page is open (handing over yet not resting), those pages' look is kept there too.
  const ownPageHandsOver = Boolean(collectiveNote) && ownPage?.status === 'handing_over';
  const ownShopOpen = ownPageHandsOver && ownPage?.resting === false;
  const effectiveScope: BookingPageScope = ownPageHandsOver ? 'combined' : scope;

  const updateConfig = useUpdateBookingPageConfig();
  const uploadLogo = useUploadVenueLogo();
  const uploadCover = useUploadVenueCover();
  const updateVenue = useUpdateVenue();

  const logoUrl = venue?.logo_url ?? null;
  const coverUrl = venue?.cover_photo_url ?? null;
  const venueName = venue?.name ?? 'Your business';

  // Config form state.
  const [primary, setPrimary] = useState('');
  const [brandEmails, setBrandEmails] = useState(false);
  const [fontPreset, setFontPreset] = useState<BookingFontPreset | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [about, setAbout] = useState('');
  const [instagram, setInstagram] = useState('');
  const [facebook, setFacebook] = useState('');
  const [tiktok, setTiktok] = useState('');
  const [x, setX] = useState('');
  const [showServices, setShowServices] = useState(false);
  const [showTeam, setShowTeam] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [servicesLayout, setServicesLayout] = useState<ServicesLayout>('sections');
  const [coverFullWidth, setCoverFullWidth] = useState(false);
  const [logoCrop, setLogoCrop] = useState<BookingPageImageFraming | null>(null);
  const [coverCropBox, setCoverCropBox] = useState<BookingPageCoverCropBox | null>(null);
  const [contactDisplay, setContactDisplay] = useState<ContactDisplay>(() => resolveContactDisplay(null));
  const [openSheet, setOpenSheet] = useState<
    null | 'gallery' | 'service' | 'team' | 'logoFraming' | 'coverCrop'
  >(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  // The last config JSON we persisted (or seeded). Autosave compares against THIS,
  // not the refetched config, so server-side normalisation can never loop and a
  // not-yet-seeded mount can never overwrite stored config with empty state.
  const lastSavedJsonRef = useRef<string | null>(null);

  // Embed accent colour (a VENUE column, separate from the booking_page_config
  // brand colours) — drives the embed iframe `?accent=`. Autosaves via
  // useUpdateVenue (mirrors the web WidgetSection persistAccent), debounced and
  // compared against the last-persisted value so it never loops.
  const [embedAccent, setEmbedAccent] = useState('');
  const [embedAccentStatus, setEmbedAccentStatus] = useState<SaveStatus>('idle');
  const lastSavedEmbedAccentRef = useRef<string | null>(null);
  // "Accent colour saved." fades after 2.5 s, as on the web, so it never reads as
  // stale when the other scope shows the same field.
  const embedAccentIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (embedAccentIdleTimerRef.current) clearTimeout(embedAccentIdleTimerRef.current);
    },
    [],
  );

  // Inline booking-page slug (co-located with the embed/URL — web parity). Edited
  // here AND on venue-profile; both PATCH `slug` via the same endpoint.
  const [slugInput, setSlugInput] = useState('');
  const [slugDebounced, setSlugDebounced] = useState<string | null>(null);
  const [slugSaveStatus, setSlugSaveStatus] = useState<SaveStatus>('idle');

  // Seed from the venue's stored config — once per venue id (background refetches
  // return the same id, so unsaved edits are preserved). Tab + cover defaults are
  // OPT-IN (=== true), matching the web/server (new venues: tabs off, cover contained).
  useEffect(() => {
    if (!venue) return;
    const cfg = venue.booking_page_config ?? {};
    // eslint-disable-next-line react-hooks/set-state-in-effect -- seed local form state when the venue loads
    setPrimary(cfg.brand_primary ?? '');
    setBrandEmails(cfg.brand_emails === true);
    setFontPreset(isBookingFontPreset(cfg.font_preset) ? cfg.font_preset : 'default');
    setAnnouncement(cfg.announcement ?? '');
    setAbout(cfg.about ?? '');
    setInstagram(cfg.social_links?.instagram ?? '');
    setFacebook(cfg.social_links?.facebook ?? '');
    setTiktok(cfg.social_links?.tiktok ?? '');
    setX(cfg.social_links?.x ?? '');
    setShowServices(cfg.show_services_tab === true);
    setShowTeam(cfg.show_team_tab === true);
    setShowAbout(cfg.show_about_tab === true);
    setContactDisplay(resolveContactDisplay(cfg));
    setServicesLayout(resolveServicesLayout(cfg));
    setCoverFullWidth(cfg.cover_full_width === true);
    setLogoCrop(cfg.logo_crop ?? null);
    setCoverCropBox(cfg.cover_crop_box ?? null);
    lastSavedJsonRef.current = configJsonFromStored(cfg);
    setSaveStatus('idle');
    // Embed accent (venue column) — seed normalised (no `#`), tracking baseline.
    const seededAccent = normalizeEmbedAccentHex(venue.embed_accent_colour) ?? '';
    setEmbedAccent(seededAccent);
    lastSavedEmbedAccentRef.current = seededAccent;
    setEmbedAccentStatus('idle');
    // Slug (venue column) — seed the editable field + clear any pending check.
    setSlugInput(venue.slug ?? '');
    setSlugDebounced(null);
    setSlugSaveStatus('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.id]);

  // A member's "Our locations" choice saves on its own (MemberContactDetails, combined scope). Follow
  // the stored value, and the autosave baseline with it, so the next autosave of anything else here
  // does not send the old choice back (review 14 Dec 2026).
  const storedContactDisplayJson = JSON.stringify(venue?.booking_page_config?.contact_display ?? null);
  const seenContactDisplayRef = useRef(storedContactDisplayJson);
  useEffect(() => {
    if (seenContactDisplayRef.current === storedContactDisplayJson) return;
    seenContactDisplayRef.current = storedContactDisplayJson;
    if (!venue) return;
    const next = resolveContactDisplay(venue.booking_page_config ?? null);
    const baseline = lastSavedJsonRef.current !== null ? (JSON.parse(lastSavedJsonRef.current) as Record<string, unknown>) : null;
    // This screen's own autosave coming back: a newer choice made since must not be undone (review 15 Dec).
    if (baseline && JSON.stringify(baseline.contact_display ?? null) === JSON.stringify(next)) return;
    setContactDisplay(next);
    if (baseline) {
      baseline.contact_display = next;
      lastSavedJsonRef.current = JSON.stringify(baseline);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedContactDisplayJson]);

  const normalizedPrimary = useMemo(() => normalizeHexColor(primary), [primary]);
  const lowContrast = normalizedPrimary ? primaryNeedsDarkText(normalizedPrimary) : false;
  const colourError = primary.trim() !== '' && !normalizedPrimary;

  // Assembled editor config (the keys this screen autosaves) + the stored baseline.
  const editorConfig = useMemo(
    () =>
      assembleConfig({
        primary, brandEmails, fontPreset, announcement, about,
        instagram, facebook, tiktok, x,
        showServices, showTeam, showAbout, servicesLayout, coverFullWidth, logoCrop, coverCropBox, contactDisplay,
      }),
    [primary, brandEmails, fontPreset, announcement, about, instagram, facebook, tiktok, x,
      showServices, showTeam, showAbout, servicesLayout, coverFullWidth, logoCrop, coverCropBox, contactDisplay],
  );
  const editorConfigJson = useMemo(() => JSON.stringify(editorConfig), [editorConfig]);

  // Autosave: debounce a PATCH whenever the assembled config diverges from the
  // last value we persisted. Skips while a colour field holds invalid text or
  // before the form has seeded.
  useEffect(() => {
    if (!isAdmin || isLoading || !venue) return;
    if (colourError) return;
    if (lastSavedJsonRef.current === null) return; // not seeded yet
    if (editorConfigJson === lastSavedJsonRef.current) return;
    const sent = editorConfig;
    const sentJson = editorConfigJson;
    const handle = setTimeout(() => {
      setSaveStatus('saving');
      // Autosave is silent (no haptic — it fires on every debounced edit); the
      // header status line is the feedback. Discrete actions (uploads, crops)
      // still haptic.
      updateConfig
        .mutateAsync(sent)
        .then(() => {
          lastSavedJsonRef.current = sentJson;
          setSaveStatus('saved');
        })
        .catch(() => setSaveStatus('error'));
    }, 700);
    return () => clearTimeout(handle);
    // editorConfig/editorConfigJson captured per-run; ref reads are intentional.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorConfigJson, colourError, isAdmin, isLoading]);

  // Embed accent: normalised current value; `null` while the field holds invalid
  // partial input (so we don't autosave garbage). Empty field = cleared (valid).
  const embedAccentTrimmed = embedAccent.trim();
  const embedAccentNormalized = normalizeEmbedAccentHex(embedAccent);
  const embedAccentInvalid = embedAccentTrimmed !== '' && embedAccentNormalized === null;

  // Autosave the embed accent (a venue column) when it diverges from the last
  // persisted value. The baseline + comparison are the NORMALISED form so typing
  // "#" then 6 digits saves once, and a cleared field saves ''. Mirrors the web
  // WidgetSection debounce-and-save.
  useEffect(() => {
    if (!isAdmin || isLoading || !venue) return;
    if (lastSavedEmbedAccentRef.current === null) return; // not seeded
    if (embedAccentInvalid) return;
    const next = embedAccentNormalized ?? ''; // '' clears it
    if (next === lastSavedEmbedAccentRef.current) return;
    const handle = setTimeout(() => {
      setEmbedAccentStatus('saving');
      updateVenue
        .mutateAsync({ embed_accent_colour: next })
        .then(() => {
          lastSavedEmbedAccentRef.current = next;
          setEmbedAccentStatus('saved');
          if (embedAccentIdleTimerRef.current) clearTimeout(embedAccentIdleTimerRef.current);
          embedAccentIdleTimerRef.current = setTimeout(() => setEmbedAccentStatus('idle'), 2500);
        })
        .catch(() => setEmbedAccentStatus('error'));
    }, 700);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedAccentNormalized, embedAccentInvalid, isAdmin, isLoading]);

  const applyPalette = (palettePrimary: string) => {
    setPrimary(palettePrimary);
  };

  async function handleLogoUpload() {
    const picked = await pickVenueImage();
    if (!picked) return;
    try {
      await uploadLogo.mutateAsync(picked);
      setLogoCrop(null); // a new logo invalidates the old framing
      hapticSuccess();
      toast.success('Logo updated.');
    } catch (e) {
      hapticWarning();
      toast.error(e instanceof ApiError ? e.message : 'Could not upload the logo.');
    }
  }

  async function handleCoverUpload() {
    const picked = await pickVenueImage();
    if (!picked) return;
    try {
      await uploadCover.mutateAsync(picked);
      setCoverCropBox(null); // a new cover invalidates the old crop
      hapticSuccess();
      toast.success('Cover photo updated.');
    } catch (e) {
      hapticWarning();
      toast.error(e instanceof ApiError ? e.message : 'Could not upload the cover photo.');
    }
  }

  async function handleRemoveImage(which: 'logo' | 'cover') {
    try {
      await updateVenue.mutateAsync(
        which === 'logo' ? { logo_url: null } : { cover_photo_url: null },
      );
      if (which === 'logo') setLogoCrop(null);
      else setCoverCropBox(null);
      hapticSuccess();
      toast.success(which === 'logo' ? 'Logo removed.' : 'Cover photo removed.');
    } catch (e) {
      hapticWarning();
      toast.error(e instanceof ApiError ? e.message : 'Could not remove the image.');
    }
  }

  // Toggle the "Meet the team" tab. Web parity: turning it OFF cascades
  // `hidden:true` onto every existing team profile (hideAllTeamProfilesOnPage) so
  // re-enabling the tab later does not silently re-expose members who were
  // previously visible. The tab flag itself still autosaves via the config
  // baseline; we PATCH the cascaded team_profiles directly (a sheet-managed key
  // the config autosave intentionally omits).
  const handleToggleTeam = useCallback(
    (next: boolean) => {
      setShowTeam(next);
      if (next) return; // turning ON never changes per-member hidden flags
      // In a collective the same profiles show on its page, so the own tab hides only the tab (web
      // `peopleOnCollectivePage`, review 14 Dec 2026).
      if (collectiveNote) return;
      const profiles = venue?.booking_page_config?.team_profiles;
      if (!profiles || Object.keys(profiles).length === 0) return;
      const hasVisible = Object.values(profiles).some((p) => p && p.hidden !== true);
      if (!hasVisible) return; // already all hidden — nothing to cascade
      const cascaded: Record<string, BookingTeamProfile> = {};
      for (const [id, p] of Object.entries(profiles)) {
        cascaded[id] = { ...(p ?? {}), hidden: true };
      }
      void updateConfig.mutateAsync({ team_profiles: cascaded }).catch(() => undefined);
    },
    [venue?.booking_page_config?.team_profiles, updateConfig, collectiveNote],
  );

  const slug = venue?.slug ?? null;
  const webBase = webOrigin();
  const publicUrl = slug ? `${webBase}/book/${slug}` : null;
  const accessToken = useAccessToken();
  const handleCopyUrl = useCallback(async () => {
    if (!publicUrl) return;
    await Clipboard.setStringAsync(publicUrl);
    hapticSuccess();
    toast.success('Booking link copied.');
    reportActivationEvent(accessToken, 'booking_link_copied');
  }, [publicUrl, toast, accessToken]);
  // Share link (web FR-7): the phone's share sheet; a finished share reports `booking_link_shared`.
  const handleShareUrl = useCallback(async () => {
    if (!publicUrl) return;
    const outcome = await shareBookingLink(publicUrl, venue?.name);
    if (outcome === 'failed') toast.error(SHARE_FAILED_MESSAGE);
    if (outcome === 'shared') reportActivationEvent(accessToken, 'booking_link_shared');
  }, [publicUrl, venue?.name, toast, accessToken]);
  const handleOpenPublic = useCallback(() => {
    if (!publicUrl) return;
    void WebBrowser.openBrowserAsync(publicUrl).catch(() => undefined);
  }, [publicUrl]);

  // ── Inline slug edit + availability ──────────────────────────────────────
  const slugNorm = slugInput.trim().toLowerCase();
  const currentSlug = (venue?.slug ?? '').trim().toLowerCase();
  const slugFormatValid = slugNorm === '' || /^[a-z0-9-]{1,100}$/.test(slugNorm);
  const slugChanged = slugNorm !== '' && slugNorm !== currentSlug;
  // Debounce the availability query input (only for a changed, well-formed slug).
  useEffect(() => {
    if (!slugChanged || !slugFormatValid) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- debounce reset: clear the queued slug immediately when input is empty/invalid
      setSlugDebounced(null);
      return;
    }
    const handle = setTimeout(() => setSlugDebounced(slugNorm), 450);
    return () => clearTimeout(handle);
  }, [slugNorm, slugChanged, slugFormatValid]);
  const slugAvail = useSlugAvailable(slugDebounced);
  const slugAvailable = slugAvail.data?.available ?? null;
  const slugCanSave =
    isAdmin &&
    slugChanged &&
    slugFormatValid &&
    slugAvailable === true &&
    !updateVenue.isPending;
  const handleSaveSlug = useCallback(async () => {
    if (!slugCanSave) return;
    setSlugSaveStatus('saving');
    try {
      await updateVenue.mutateAsync({ slug: slugNorm });
      hapticSuccess();
      setSlugSaveStatus('saved');
      toast.success('Web address updated.');
    } catch (e) {
      hapticWarning();
      setSlugSaveStatus('error');
      toast.error(e instanceof ApiError ? e.message : 'Could not update the web address.');
    }
  }, [slugCanSave, slugNorm, toast, updateVenue]);

  // ── Website embed + QR code (EmbedAndQrSection) ──────────────────────────
  // The accent is one venue setting whichever page the embed shows, so it lives
  // here and autosaves above; the section renders it in both scopes.
  const embedAccentField = useMemo<EmbedAccentField>(
    () => ({
      value: embedAccent,
      normalized: embedAccentNormalized,
      invalid: embedAccentInvalid,
      status: embedAccentStatus,
      onChange: (v: string) => {
        setEmbedAccent(v.replace(/[^a-fA-F0-9#]/g, '').slice(0, 7));
        setEmbedAccentStatus('idle');
      },
      onReset: () => setEmbedAccent(''),
    }),
    [embedAccent, embedAccentNormalized, embedAccentInvalid, embedAccentStatus],
  );
  // The own page's "What to embed" choice, and the combined scope's locked
  // target (web 4a05756e: host and members, once the page is live).
  const embedOptions = useMemo(
    () => collectiveEmbedOptions(collectivesQuery.data?.collectives ?? []),
    [collectivesQuery.data?.collectives],
  );
  const combinedEmbed = useMemo(
    () =>
      collectiveNote
        ? combinedScopeEmbedTarget(
            (collectivesQuery.data?.collectives ?? []).find((c) => c.id === collectiveNote.id) ?? null,
          )
        : null,
    [collectiveNote, collectivesQuery.data?.collectives],
  );

  const cfg = venue?.booking_page_config;
  const galleryCount = cfg?.gallery?.length ?? 0;
  const servicePhotoCount = cfg?.service_photos ? Object.keys(cfg.service_photos).length : 0;
  const teamProfileCount = cfg?.team_profiles
    ? Object.values(cfg.team_profiles).filter(
        (p) => p && (p.photo || p.bio?.trim() || p.specialties?.trim()),
      ).length
    : 0;

  const saveLabel =
    saveStatus === 'saving'
      ? 'Saving…'
      : saveStatus === 'saved'
        ? 'All changes saved'
        : saveStatus === 'error'
          ? 'Couldn’t save'
          : '';

  if (!isLoading && !isAdmin) {
    return (
      <Screen scroll keyboardAvoiding contentContainerStyle={styles.content}>
        <Stack.Screen options={{ headerShown: true, title: 'Booking page' }} />
        <EmptyState
          title="Admins only"
          message="Only business admins can edit the public booking page."
        />
        {/* The marketplace card is read only for staff, as on the web. */}
        <MarketplaceSection isAdmin={false} />
      </Screen>
    );
  }

  // What still counts of a resting own page, edited on the combined scope (web BookingPageEditor
  // `focus`): the logo and colour on this business's emails, and a member's people on the page.
  const stillYoursToSet = ownPageHandsOver && collectiveNote ? (
    <>
      <SectionHeader title="Still yours to set" />
      <Text variant="bodySmall" tone="secondary">
        {ownShopOpen
          ? 'Each business sets these for itself while it is in the collective. Your online shop and gift voucher pages use them too. Changes save automatically.'
          : 'Each business sets these for itself while it is in the collective. Changes save automatically.'}
      </Text>
      <Card style={styles.card} testID="still-yours-emails">
        <Text variant="label">{ownShopOpen ? 'Your shop, vouchers and emails' : 'Your emails'}</Text>
        <Text variant="caption" tone="muted">
          {ownShopOpen
            ? 'The logo, cover photo, colour and font on your online shop and gift voucher pages, and the logo and colour on the emails your clients get about bookings with you.'
            : 'The logo and colour on the emails your clients get about their bookings with you.'}
        </Text>
        <ImageRow
          label="Logo"
          imageUrl={logoUrl}
          uploading={uploadLogo.isPending}
          removing={updateVenue.isPending}
          onUpload={() => void handleLogoUpload()}
          onRemove={() => void handleRemoveImage('logo')}
          adjustLabel="Reposition"
          onAdjust={() => setOpenSheet('logoFraming')}
        />
        {ownShopOpen ? (
          <ImageRow
            label="Cover photo"
            imageUrl={coverUrl}
            uploading={uploadCover.isPending}
            removing={updateVenue.isPending}
            onUpload={() => void handleCoverUpload()}
            onRemove={() => void handleRemoveImage('cover')}
            adjustLabel="Crop"
            onAdjust={() => setOpenSheet('coverCrop')}
            wide
            cropBox={coverCropBox}
          />
        ) : null}
        <ColourField
          label="Brand colour"
          value={primary}
          preview={normalizedPrimary}
          onChange={setPrimary}
          onReset={() => setPrimary('')}
        />
        <SwatchRow onPick={(hex) => setPrimary(hex)} />
        {ownShopOpen ? (
          <>
            <Text variant="label" tone="secondary" style={styles.fontLabel}>Font style</Text>
            <View style={styles.chipWrap}>
              {BOOKING_FONT_PRESETS.map((preset) => {
                const selected = fontPreset === preset.key;
                return (
                  <Pressable
                    key={preset.key}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setFontPreset(preset.key)}
                    style={({ pressed }) => [
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.brand : colors.surface,
                        borderColor: selected ? colors.brand : colors.border,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}>
                    <Text variant="label" color={selected ? colors.onBrand : colors.textSecondary}>
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
        <View style={styles.brandEmailsRow}>
          <SwitchRow
            label="Use my brand colour in customer emails"
            value={brandEmails && normalizedPrimary !== null}
            onValueChange={(next) => {
              if (normalizedPrimary) setBrandEmails(next);
            }}
          />
          <Text variant="caption" tone="muted">
            {normalizedPrimary
              ? `Buttons, links and highlights in booking confirmations, reminders and receipts. Leave this off to keep the ResNeo colours.${
                  lowContrast ? ' A light colour is darkened a little in emails so white button text stays readable.' : ''
                }`
              : 'Choose a brand colour first.'}
          </Text>
        </View>
        {colourError ? (
          <Text variant="bodySmall" tone="danger">
            Colours must be a 6-digit hex like #003b6f. Fix this to keep saving.
          </Text>
        ) : null}
      </Card>
      {collectiveNote.isHost ? null : (
        <Card style={styles.card} testID="still-yours-people">
          <Text variant="label">{collectiveSettingsCopy.yourPeopleTitle}</Text>
          <Text variant="caption" tone="muted">
            Photos, bios, and specialties for your own team on the collective page. The host can change how they read there.
          </Text>
          <NavRow
            label="Team profiles"
            summary={teamProfileCount > 0 ? `${teamProfileCount} with a profile` : 'Add photos & bios'}
            onPress={() => setOpenSheet('team')}
          />
        </Card>
      )}
      <LogoFramingSheet
        visible={openSheet === 'logoFraming'}
        imageUrl={logoUrl}
        value={logoCrop}
        onClose={() => setOpenSheet(null)}
        onSave={(next) => {
          setLogoCrop(next);
          setOpenSheet(null);
        }}
      />
      {ownShopOpen ? (
        <CoverCropperSheet
          visible={openSheet === 'coverCrop'}
          imageUrl={coverUrl}
          value={coverCropBox}
          onClose={() => setOpenSheet(null)}
          onSave={(next) => {
            setCoverCropBox(next);
            setOpenSheet(null);
          }}
        />
      ) : null}
    </>
  ) : null;

  // The combined scope: the host's manager inline, or the member's summary.
  if (collectiveNote && effectiveScope === 'combined') {
    return (
      <Screen scroll keyboardAvoiding contentContainerStyle={styles.content}>
        <Stack.Screen
          options={{
            headerShown: true,
            title: 'Booking page',
            headerRight: () =>
              ownPageHandsOver && saveLabel ? (
                <Text
                  variant="caption"
                  color={saveStatus === 'error' ? colors.danger : colors.textMuted}
                  style={styles.saveStatus}>
                  {saveLabel}
                </Text>
              ) : null,
          }}
        />
        <CombinedPageScopeSwitch
          collective={collectiveNote}
          scope={effectiveScope}
          onScopeChange={setScope}
          statusLine={ownPageStatus}
          resting={ownPageHandsOver}
          ownPageShowing={ownPage?.status === 'showing'}
        />
        <CombinedPageScopeContent
          collectiveId={collectiveNote.id}
          onOpenManageCollective={() => router.push('/collective-area' as Href)}
          onOpenLinkedVenues={() => router.push('/linked-venues' as Href)}
          onDissolved={() => setScope('own')}
          peopleEditedBelow={ownPageHandsOver}
          onEditPeople={() => setOpenSheet('team')}
        />
        {stillYoursToSet}
        <TeamProfilesSheet
          visible={openSheet === 'team'}
          onClose={() => setOpenSheet(null)}
          title={collectiveSettingsCopy.yourPeopleTitle}
        />
        {combinedEmbed ? (
          <EmbedAndQrSection
            webBase={webBase}
            venueSlug={slug}
            venueName={venueName}
            accent={embedAccentField}
            lockedCollective={combinedEmbed}
          />
        ) : null}
        {/* Web parity: the marketplace card closes the tab in either scope. */}
        <MarketplaceSection isAdmin={isAdmin} />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboardAvoiding contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Booking page',
          headerRight: () =>
            saveLabel ? (
              <Text
                variant="caption"
                color={saveStatus === 'error' ? colors.danger : colors.textMuted}
                style={styles.saveStatus}>
                {saveLabel}
              </Text>
            ) : null,
        }}
      />

      {collectiveNote ? (
        <>
          <CombinedPageScopeSwitch
            collective={collectiveNote}
            scope={effectiveScope}
            onScopeChange={setScope}
            statusLine={ownPageStatus}
            resting={ownPageHandsOver}
            ownPageShowing={ownPage?.status === 'showing'}
          />
          <Text variant="bodySmall" tone="secondary" testID="own-page-scope-note">
            {ownScopeNote}
          </Text>
        </>
      ) : null}

      {/* Live preview */}
      <BookingPagePreview
        venueName={venueName}
        logoUrl={logoUrl}
        coverUrl={coverUrl}
        coverFullWidth={coverFullWidth}
        coverCropBox={coverCropBox}
        logoCrop={logoCrop}
        primary={normalizedPrimary}
        fontPreset={fontPreset}
        announcement={announcement}
      />

      {/* Public URL + inline slug editor */}
      <SectionHeader title="Your booking page" />
      <Card style={styles.card}>
        {publicUrl ? (
          <>
            <Text variant="bodySmall" tone="secondary" numberOfLines={1}>
              {publicUrl.replace(/^https?:\/\//, '')}
            </Text>
            <View style={styles.urlActions}>
              <Button label="Copy link" variant="secondary" size="sm" onPress={() => void handleCopyUrl()} />
              <Button label="Share link" variant="secondary" size="sm" onPress={() => void handleShareUrl()} />
              <Button label="Open page" variant="secondary" size="sm" onPress={handleOpenPublic} />
            </View>
          </>
        ) : (
          <Text variant="bodySmall" tone="muted">Set a web address below to publish your page.</Text>
        )}

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* Editable slug — co-located with the URL (web parity). Same PATCH as
            venue-profile; both edit `slug`. */}
        <Input
          label="Web address"
          value={slugInput}
          onChangeText={(v) => {
            setSlugInput(v.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
            setSlugSaveStatus('idle');
          }}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={100}
          placeholder="my-venue"
          helper={`/book/${slugNorm || 'my-venue'}`}
        />
        <SlugHint
          changed={slugChanged}
          formatValid={slugFormatValid}
          checking={slugChanged && slugFormatValid && slugAvail.isFetching}
          available={slugAvailable}
          saved={slugSaveStatus === 'saved' && !slugChanged}
        />
        {slugChanged ? (
          <Button
            label="Save web address"
            variant="secondary"
            size="sm"
            disabled={!slugCanSave}
            loading={slugSaveStatus === 'saving'}
            onPress={() => void handleSaveSlug()}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => router.push('/manage/venue-profile' as Href)}>
          <Text variant="caption" color={colors.brand}>Edit full business profile →</Text>
        </Pressable>
      </Card>

      <ContactDetailsSection
        description="Your name, address, phone, email and website. Business profile edits the same details, and your emails and receipts use them too."
        values={{
          name: venue?.name ?? null,
          address: venue?.address ?? null,
          phone: venue?.phone ?? null,
          email: venuePublicEmail(venue),
          website: venue?.website_url ?? null,
        }}
        onEdit={() => router.push('/manage/venue-profile' as Href)}
        display={contactDisplay}
        onDisplayChange={setContactDisplay}
        aboutTabOff={!showAbout}
        emailNote="Email is off until you switch it on. Clients who reply to your emails reach the address they see here."
        guestEmail={{ address: venuePublicEmail(venue), loginEmails: venue?.login_emails ?? [] }}
      />

      {/* Website embed (iframe snippet + accent colour) and the QR code. */}
      <EmbedAndQrSection
        webBase={webBase}
        venueSlug={slug}
        venueName={venueName}
        accent={embedAccentField}
        collectiveOptions={embedOptions}
      />

      {/* Branding */}
      <SectionHeader title="Branding" />
      <Card style={styles.card}>
        <Text variant="label" tone="secondary">Quick palettes</Text>
        <View style={styles.paletteRow}>
          {BOOKING_THEME_PRESETS.map((preset) => {
            const selected = normalizedPrimary === preset.primary;
            return (
              <Pressable
                key={preset.key}
                accessibilityRole="button"
                accessibilityLabel={`${preset.label} palette`}
                accessibilityState={{ selected }}
                onPress={() => applyPalette(preset.primary)}
                style={({ pressed }) => [
                  styles.palette,
                  {
                    borderColor: selected ? colors.text : colors.border,
                    borderWidth: selected ? 2 : 1,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}>
                <View style={[styles.paletteSwatch, { backgroundColor: preset.primary }]} />
              </Pressable>
            );
          })}
        </View>

        <ColourField
          label="Brand colour"
          value={primary}
          preview={normalizedPrimary}
          onChange={setPrimary}
          onReset={() => setPrimary('')}
        />
        {lowContrast ? (
          <Text variant="caption" color={colors.warning}>
            This colour is light, so white button text may be hard to read on the booking page.
          </Text>
        ) : null}
        <SwatchRow onPick={(hex) => setPrimary(hex)} />

        {/* Brand colour in customer emails (web 2026-09-02): off by default, and
            nothing without a brand colour. A light colour is darkened server-side
            until white button text stays readable. The "Powered by ResNeo" link
            and platform mail keep the navy. Venue pages only. */}
        <View style={styles.brandEmailsRow}>
          <SwitchRow
            label="Use my brand colour in customer emails"
            value={brandEmails && normalizedPrimary !== null}
            onValueChange={(next) => {
              if (normalizedPrimary) setBrandEmails(next);
            }}
          />
          <Text variant="caption" tone="muted">
            {normalizedPrimary
              ? `Buttons, links and highlights in booking confirmations, reminders and receipts. Leave this off to keep the ResNeo colours.${
                  lowContrast ? ' A light colour is darkened a little in emails so white button text stays readable.' : ''
                }`
              : 'Choose a brand colour first.'}
          </Text>
        </View>

        <Text variant="label" tone="secondary" style={styles.fontLabel}>Font style</Text>
        <View style={styles.chipWrap}>
          {BOOKING_FONT_PRESETS.map((preset) => {
            const selected = fontPreset === preset.key;
            return (
              <Pressable
                key={preset.key}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setFontPreset(preset.key)}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: selected ? colors.brand : colors.surface,
                    borderColor: selected ? colors.brand : colors.border,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}>
                <Text variant="label" color={selected ? colors.onBrand : colors.textSecondary}>
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {/* Simplification (audit 12, Low): rendering each chip in its own Google
            typeface would mean bundling 11 extra @expo-google-fonts packages
            (one per family). The chip label names the family instead; the chosen
            font renders for real on the live page — verify via "Open page". */}
        <Text variant="caption" tone="muted">
          The typeface name is shown in brackets; it renders for real on your live page.
        </Text>
      </Card>

      {/* Announcement */}
      <SectionHeader title="Announcement banner" />
      <Card style={styles.card}>
        <Input
          label="Message"
          optional
          helper="A short note shown across the very top of your page."
          value={announcement}
          onChangeText={setAnnouncement}
          maxLength={BOOKING_ANNOUNCEMENT_MAX}
        />
      </Card>

      {/* Logo & cover */}
      <SectionHeader title="Logo & cover" />
      <Card style={styles.card}>
        <ImageRow
          label="Logo"
          imageUrl={logoUrl}
          uploading={uploadLogo.isPending}
          removing={updateVenue.isPending}
          onUpload={() => void handleLogoUpload()}
          onRemove={() => void handleRemoveImage('logo')}
          adjustLabel="Reposition"
          onAdjust={() => setOpenSheet('logoFraming')}
        />
        <ImageRow
          label="Cover photo"
          imageUrl={coverUrl}
          uploading={uploadCover.isPending}
          removing={updateVenue.isPending}
          onUpload={() => void handleCoverUpload()}
          onRemove={() => void handleRemoveImage('cover')}
          adjustLabel="Crop"
          onAdjust={() => setOpenSheet('coverCrop')}
          wide
          cropBox={coverCropBox}
        />
        <Text variant="label" tone="secondary">Cover layout</Text>
        <Segmented<'full' | 'contained'>
          options={[
            { value: 'contained', label: 'Contained' },
            { value: 'full', label: 'Full width' },
          ]}
          value={coverFullWidth ? 'full' : 'contained'}
          onChange={(next) => setCoverFullWidth(next === 'full')}
        />
      </Card>

      {/* Public page tabs (each toggle co-located with what it controls) */}
      <SectionHeader title="Public page tabs" />
      <Card style={styles.card}>
        <SwitchRow label="Services tab" value={showServices} onValueChange={setShowServices} />
        {showServices ? (
          <NavRow
            label="Service photos"
            summary={servicePhotoCount > 0 ? `${servicePhotoCount} added` : 'Add a photo per service'}
            onPress={() => setOpenSheet('service')}
          />
        ) : null}
        {/* How services are listed — only once the venue has categories; a
            venue with none renders one flat list whatever this says (web parity). */}
        {venueHasCategories ? (
          <View style={styles.layoutBlock}>
            <Text variant="bodyMedium">How services are listed</Text>
            <Segmented
              options={[
                { value: 'sections', label: 'Sections' },
                { value: 'accordion', label: 'Collapsible' },
              ]}
              value={servicesLayout}
              onChange={(next) => setServicesLayout(next)}
            />
            <Text variant="caption" tone="muted">
              {servicesLayout === 'sections'
                ? 'Every category as a headed section, with a menu that jumps between them.'
                : 'Categories start closed; customers open the ones they want.'}
            </Text>
          </View>
        ) : null}

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SwitchRow label="Meet the team tab" value={showTeam} onValueChange={handleToggleTeam} />
        {collectiveNote ? (
          <Text variant="caption" tone="muted">
            {`This only changes your own page. Your people still show on the ${collectiveNote.name} page.`}
          </Text>
        ) : null}
        {showTeam || collectiveNote ? (
          <NavRow
            label="Team profiles"
            summary={teamProfileCount > 0 ? `${teamProfileCount} with a profile` : 'Add photos & bios'}
            onPress={() => setOpenSheet('team')}
          />
        ) : null}

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SwitchRow label="About tab" value={showAbout} onValueChange={setShowAbout} />
        {showAbout ? (
          <View style={styles.aboutBlock}>
            <Input
              label="About / welcome"
              optional
              value={about}
              onChangeText={setAbout}
              multiline
              style={styles.multiline}
              maxLength={BOOKING_ABOUT_MAX}
            />
            <Input label="Instagram" optional value={instagram} onChangeText={setInstagram} autoCapitalize="none" maxLength={BOOKING_SOCIAL_MAX} />
            <Input label="Facebook" optional value={facebook} onChangeText={setFacebook} autoCapitalize="none" maxLength={BOOKING_SOCIAL_MAX} />
            <Input label="TikTok" optional value={tiktok} onChangeText={setTiktok} autoCapitalize="none" maxLength={BOOKING_SOCIAL_MAX} />
            <Input label="X (Twitter)" optional value={x} onChangeText={setX} autoCapitalize="none" maxLength={BOOKING_SOCIAL_MAX} />
            <NavRow
              label="Photo gallery"
              summary={galleryCount > 0 ? `${galleryCount}/12 photos` : 'Showcase your space'}
              onPress={() => setOpenSheet('gallery')}
            />
          </View>
        ) : null}
      </Card>

      {colourError ? (
        <Text variant="bodySmall" tone="danger">
          Colours must be a 6-digit hex like #003b6f. Fix this to keep saving.
        </Text>
      ) : null}

      {/* ResNeo marketplace: last on the page, as on the web's Booking Page tab. */}
      <MarketplaceSection isAdmin={isAdmin} />

      <GalleryEditorSheet visible={openSheet === 'gallery'} onClose={() => setOpenSheet(null)} />
      <ServicePhotosSheet visible={openSheet === 'service'} onClose={() => setOpenSheet(null)} />
      <TeamProfilesSheet visible={openSheet === 'team'} onClose={() => setOpenSheet(null)} />
      <LogoFramingSheet
        visible={openSheet === 'logoFraming'}
        imageUrl={logoUrl}
        value={logoCrop}
        onClose={() => setOpenSheet(null)}
        onSave={(next) => {
          setLogoCrop(next);
          setOpenSheet(null);
        }}
      />
      <CoverCropperSheet
        visible={openSheet === 'coverCrop'}
        imageUrl={coverUrl}
        value={coverCropBox}
        onClose={() => setOpenSheet(null)}
        onSave={(next) => {
          setCoverCropBox(next);
          setOpenSheet(null);
        }}
      />
    </Screen>
  );
}

/** Inline availability hint under the slug field (mirrors venue-profile). */
function SlugHint({
  changed,
  formatValid,
  checking,
  available,
  saved,
}: {
  changed: boolean;
  formatValid: boolean;
  checking: boolean;
  available: boolean | null;
  saved: boolean;
}) {
  const { colors } = useTheme();
  if (!formatValid) {
    return (
      <Text variant="caption" color={colors.danger}>
        Use lowercase letters, numbers and hyphens only.
      </Text>
    );
  }
  if (!changed) {
    return saved ? (
      <Text variant="caption" color={colors.success}>This is your current web address.</Text>
    ) : null;
  }
  if (checking) {
    return <Text variant="caption" tone="muted">Checking availability…</Text>;
  }
  if (available === true) {
    return <Text variant="caption" color={colors.success}>This address is available.</Text>;
  }
  if (available === false) {
    return (
      <Text variant="caption" color={colors.danger}>
        Already taken. Choose a different address.
      </Text>
    );
  }
  return null;
}

/** A row of quick colour swatches that set the brand colour. */
function SwatchRow({ onPick }: { onPick: (hex: string) => void }) {
  return (
    <View style={styles.swatchRow}>
      {COLOUR_SWATCHES.map((hex) => (
        <Pressable
          key={hex}
          accessibilityRole="button"
          accessibilityLabel={`Use ${hex}`}
          onPress={() => onPick(hex)}
          style={({ pressed }) => [styles.swatch, { backgroundColor: hex, opacity: pressed ? 0.7 : 1 }]}
        />
      ))}
    </View>
  );
}

function SwitchRow({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <View style={styles.switchRow}>
      <Text variant="bodyMedium" style={styles.flex1}>{label}</Text>
      <Switch value={value} onValueChange={onValueChange} />
    </View>
  );
}

/** A tappable row that opens a sub-editor (sheet), with a one-line summary. */
function NavRow({
  label,
  summary,
  onPress,
}: {
  label: string;
  summary: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.navRow,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
      ]}>
      <View style={styles.flex1}>
        <Text variant="bodyMedium">{label}</Text>
        <Text variant="caption" tone="muted">{summary}</Text>
      </View>
      <Text variant="bodyMedium" tone="muted">›</Text>
    </Pressable>
  );
}

function ImageRow({
  label,
  imageUrl,
  uploading,
  removing,
  onUpload,
  onRemove,
  adjustLabel,
  onAdjust,
  wide = false,
  cropBox = null,
}: {
  label: string;
  imageUrl: string | null;
  uploading: boolean;
  removing: boolean;
  onUpload: () => void;
  onRemove: () => void;
  adjustLabel?: string;
  onAdjust?: () => void;
  /** A cover: draw it at the page's shape rather than as a square. */
  wide?: boolean;
  cropBox?: BookingPageCoverCropBox | null;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.imageRow}>
      {wide && imageUrl ? (
        // The cover as the page shows it: bounded width, height following the
        // photo or its crop (web `BOOKING_PAGE_COVER_SETTINGS_FRAME_CLASS`).
        <View style={[styles.coverThumb, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <CoverThumb coverUrl={imageUrl} cropBox={cropBox} />
        </View>
      ) : (
        <View style={[styles.imageThumb, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {imageUrl ? (
            <Image source={{ uri: imageUrl }} style={styles.imageThumbInner} contentFit="cover" />
          ) : (
            <Text variant="caption" tone="muted">None</Text>
          )}
        </View>
      )}
      <View style={styles.imageMeta}>
        <Text variant="bodyMedium">{label}</Text>
        <View style={styles.imageActions}>
          <Button
            label={imageUrl ? 'Change' : 'Upload'}
            variant="secondary"
            size="sm"
            loading={uploading}
            onPress={onUpload}
          />
          {imageUrl && adjustLabel && onAdjust ? (
            <Button label={adjustLabel} variant="secondary" size="sm" onPress={onAdjust} />
          ) : null}
          {imageUrl ? (
            <Button label="Remove" variant="ghost" size="sm" loading={removing} onPress={onRemove} />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.base,
    gap: spacing.sm,
    paddingBottom: spacing['3xl'],
  },
  card: {
    gap: spacing.md,
  },
  saveStatus: {
    marginRight: spacing.sm,
  },
  urlActions: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  paletteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  palette: {
    flexDirection: 'row',
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  paletteSwatch: {
    width: 26,
    height: 32,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: radius.full,
  },
  fontLabel: {
    marginTop: spacing.xs,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  layoutBlock: {
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  brandEmailsRow: {
    gap: spacing.xs,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.xs,
  },
  aboutBlock: {
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  imageRow: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
  },
  imageThumb: {
    width: 72,
    height: 72,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  imageThumbInner: {
    width: '100%',
    height: '100%',
  },
  coverThumb: {
    width: 144,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  imageMeta: {
    flex: 1,
    gap: spacing.sm,
  },
  imageActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flex1: {
    flex: 1,
  },
});
