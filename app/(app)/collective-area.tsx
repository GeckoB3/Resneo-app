/**
 * The Collective area: where a venue in a live shared-services collective runs it, as the web's
 * `/dashboard/collective` (2026-09-17).
 *
 *   Services  every venue's health, what needs you, and the services across the venues (a host
 *             chooses which calendars offer what, in bulk); a member sees what is on the page for
 *             it and what is parked, and suggests its own services to the host many at once
 *             (2026-10-27). A host also answers the members' suggestions, and switches between
 *             what is on the page and every venue's own services, to put any of them on the page
 *             or take them off with nobody asked (2026-10-27)
 *   Venues    the host's members, inviting any venue (2026-10-28), moving the hosting and ending
 *             the collective
 *   History   every change, filtered and downloadable
 *
 * Above the tabs, "Venues joining" tells this venue (host or member) when its link with a venue
 * invited to the collective has less than full access, which holds that venue up, and a member can
 * leave from the foot of its Services tab (2026-10-28).
 *
 * Admins only, as on the web.
 *
 * Route params (a bell about curating the page, web `/dashboard/collective?view=venues&venue=&filter=`):
 *   view=venues        open the host's Services tab on every venue's services
 *   venue=<id>         on that venue
 *   filter=suggested   on the suggestions waiting
 *   tab=venues         open the host's Venues tab (Manage combined page's pointer, CQ-10.4)
 *   tab=clients        open Clients: shared client lists (web 2026-11-15, the bell's link)
 *   tab=clients&offer=1  the host's Set it up: Clients with the one-step offer open (web
 *                      discoverability plan §2.2)
 *   tab=settings       open Settings: every setting that applies to the collective (card-on-file
 *                      plan §21, D27), as Booking settings' "See all collective settings" does
 *
 * The sections are one control (D28): the current section with a chevron, opening the list, since
 * six tabs do not fit a phone.
 *
 * "What needs you" above the tabs also carries shared client lists (plan P7): a request to share,
 * with Share now (then the Clients tab, and Bring together when the lists need it) and Not now, and
 * the clients waiting to be checked. Hidden on the Clients tab, which shows the same rows itself.
 *
 * A host whose collective has nothing on the page yet reads it from the collectives list, and opens
 * on Venues while it has no other venue, to invite one or end it (CQ-10.3).
 */
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  HostingRequestBanner,
  LeaveCollectiveCard,
  PausedHostingBanner,
  LapsedVenuesNotice,
  CollectiveNameNotice,
  TodoStrip,
  VenueHealthCards,
} from '@/components/collective-area/AreaPieces';
import { HistoryPanel, VenuesPanel, type VenueRow } from '@/components/collective-area/AreaTabs';
import { ClientsPanel } from '@/components/collective-area/ClientsPanel';
import { LinkTodosCard } from '@/components/collective-area/LinkTodosCard';
import { ListingsPanel } from '@/components/collective-area/ListingsPanel';
import { SectionPicker } from '@/components/collective-area/SectionPicker';
import { SettingsPanel } from '@/components/collective-area/SettingsPanel';
import { MemberSuggestPanel } from '@/components/collective-area/MemberSuggestPanel';
import { ServicesGridBar, ServicesGridList, useServicesGrid } from '@/components/collective-area/ServicesGrid';
import { SuggestionsReviewCard } from '@/components/collective-area/SuggestionsReviewCard';
import {
  useVenueServicesPanel,
  VenueServicesBar,
  VenueServicesList,
} from '@/components/collective-area/VenueServicesPanel';
import { AdoptionRequestsCard } from '@/components/linked/setup/AdoptionSheets';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { ListSkeleton } from '@/components/ui/Skeletons';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/lib/api/client';
import { areaCopy } from '@/lib/collective-area/copy';
import { namedMembers, sharesNameInCollective } from '@/lib/collective-area/names';
import { areaCollectiveWithFallback, type AreaCollectiveWithFallback } from '@/lib/collective-area/fallback';
import {
  buildCollectiveTodos,
  retryOutcome,
  type AreaService,
  type CollectiveCalendarGroup,
} from '@/lib/collective-area/model';
import { clientSharingCopy } from '@/lib/collective-area/client-sharing-copy';
import { clientSharingTodos } from '@/lib/collective-area/client-sharing-lines';
import { settingsCopy } from '@/lib/collective-area/settings-copy';
import {
  useClientSharingStatus,
  useClientSharingSummary,
  useDismissClientSharing,
  useSetClientSharing,
} from '@/lib/queries/useClientSharing';
import { useCollectiveRetry, useOwnCollectiveCalendars } from '@/lib/queries/useCollectiveArea';
import { useCollectives } from '@/lib/queries/useCollectives';
import { useManagedServices } from '@/lib/queries/useServicesManage';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useVenueContext } from '@/providers/VenueProvider';
import { useToast } from '@/providers/ToastProvider';
import { spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { CollectiveView } from '@/types/collectives';

type AreaTab = 'services' | 'listings' | 'venues' | 'clients' | 'history' | 'settings';
/** The host's two views of its services: what is on the page, and every venue's own (2026-10-27). */
type ServicesView = 'page' | 'venues';

/** One route param as a string, or null (expo-router hands a repeated param over as an array). */
function oneParam(value: string | string[] | undefined): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

const CURRENCY_SYMBOL: Record<string, string> = { GBP: '£', EUR: '€', USD: '$' };

export default function CollectiveAreaScreen() {
  const staffQuery = useStaffMe();
  const isAdmin = staffQuery.data?.staff?.role === 'admin';
  const servicesQuery = useManagedServices();
  const collectivesQuery = useCollectives({ enabled: isAdmin });

  const services = useMemo<AreaService[]>(() => servicesQuery.data?.services ?? [], [servicesQuery.data]);
  const groups = useMemo<CollectiveCalendarGroup[]>(
    () => servicesQuery.data?.collective_calendars ?? [],
    [servicesQuery.data],
  );
  const collective = useMemo(
    () => areaCollectiveWithFallback(services, collectivesQuery.data?.collectives),
    [services, collectivesQuery.data],
  );
  const entry = useMemo<CollectiveView | null>(
    () => (collectivesQuery.data?.collectives ?? []).find((c) => c.id === collective?.id) ?? null,
    [collectivesQuery.data, collective],
  );

  const title = 'Manage Collective';
  const header = <Stack.Screen options={{ headerShown: true, title }} />;

  if (!staffQuery.isLoading && !isAdmin) {
    return (
      <Screen>
        {header}
        <EmptyState title="Admins only" message="Only business admins can manage a collective." />
      </Screen>
    );
  }
  if (servicesQuery.isLoading || staffQuery.isLoading) {
    return (
      <Screen padded={false}>
        {header}
        <ListSkeleton rows={5} />
      </Screen>
    );
  }
  if (servicesQuery.isError) {
    return (
      <Screen>
        {header}
        <ErrorState
          message="Could not load the collective. Please check your connection."
          onRetry={() => void servicesQuery.refetch()}
        />
      </Screen>
    );
  }
  if (!collective && collectivesQuery.isLoading) {
    // The collectives list may still name one with nothing on the page yet: wait for it, so
    // "No collective" never flashes for a host (CQ-10.3).
    return (
      <Screen padded={false}>
        {header}
        <ListSkeleton rows={5} />
      </Screen>
    );
  }
  if (!collective) {
    return (
      <Screen>
        {header}
        <EmptyState
          title="No collective"
          message="Your business is not part of a collective yet. When it is, this is where you will run it."
        />
      </Screen>
    );
  }

  return (
    <AreaBody
      header={header}
      collective={collective}
      entry={entry}
      services={services}
      groups={groups}
      refreshing={servicesQuery.isRefetching || collectivesQuery.isRefetching}
      onRefresh={() => {
        void servicesQuery.refetch();
        void collectivesQuery.refetch();
      }}
    />
  );
}

function AreaBody({
  header,
  collective,
  entry,
  services,
  groups,
  refreshing,
  onRefresh,
}: {
  header: React.ReactNode;
  collective: AreaCollectiveWithFallback;
  entry: CollectiveView | null;
  services: AreaService[];
  groups: CollectiveCalendarGroup[];
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const { venue } = useVenueContext();
  const params = useLocalSearchParams<{
    view?: string;
    venue?: string;
    filter?: string;
    tab?: string;
    choose?: string;
    offer?: string;
  }>();
  // A host opens on Venues when asked, or while its collective has no other venue and nothing on the
  // page, as the web does (CQ-10.3).
  const [tab, setTab] = useState<AreaTab>(() =>
    oneParam(params.tab) === 'clients'
      ? 'clients'
      : oneParam(params.tab) === 'settings'
        ? 'settings'
        : collective.isHost &&
          (oneParam(params.tab) === 'venues' || (collective.noServices && (collective.activeMemberCount ?? 0) < 2))
        ? 'venues'
        : 'services',
  );
  // Shared client lists (web 2026-11-15): the Clients tab shows while the collective offers it,
  // and always for the host, who offers it there. A server without the route shows no tab.
  const sharing = useClientSharingStatus(collective.id);
  const showClientsTab = !sharing.isError && (collective.isHost || sharing.data?.offered === true);
  const [historyVenueId, setHistoryVenueId] = useState<string | null>(null);
  // "What needs you": a request to share and clients to check (plan P7), from the venue summary.
  const sharingSummary = useClientSharingSummary();
  const setSharing = useSetClientSharing(collective.id);
  const dismissSharing = useDismissClientSharing(collective.id);
  /** Share now said yes and the lists need bringing together: the Clients tab opens the sheet once. */
  const [openBringTogether, setOpenBringTogether] = useState(false);
  const clearBringTogether = useCallback(() => setOpenBringTogether(false), []);
  /** The host's Set it up (web discoverability §2.1): the Clients tab asks the one-step offer once. */
  const [openOffer, setOpenOffer] = useState(() => oneParam(params.tab) === 'clients' && oneParam(params.offer) === '1');
  const clearOffer = useCallback(() => setOpenOffer(false), []);
  const sharingTodoRows = tab === 'clients' ? null : clientSharingTodos(sharingSummary.data, collective.id);
  const sharingFail = (err: unknown) =>
    toast.error(err instanceof ApiError ? err.message : clientSharingCopy('cs.error.generic'));
  const sharingTodos = sharingTodoRows
    ? {
        ...sharingTodoRows,
        sharing: setSharing.isPending,
        dismissing: dismissSharing.isPending,
        onShare: () =>
          setSharing.mutate(
            { share: true },
            {
              onSuccess: (data) => {
                setHistoryVenueId(null);
                setTab('clients');
                if (data.needsBringTogether) setOpenBringTogether(true);
              },
              onError: sharingFail,
            },
          ),
        onNotNow: () => dismissSharing.mutate('request', { onError: sharingFail }),
        onSetUp: () => {
          setHistoryVenueId(null);
          setTab('clients');
          setOpenOffer(true);
        },
        onNotNowSetUp: () => dismissSharing.mutate('nudge', { onError: sharingFail }),
        onCheck: () => router.push(`/client/check?collective=${collective.id}` as Href),
      }
    : null;
  const [servicesView, setServicesView] = useState<ServicesView>(
    oneParam(params.view) === 'venues' ? 'venues' : 'page',
  );
  const retry = useCollectiveRetry(collective.id);
  // Every venue's own services. Read for the host only; on a server from before 2026-10-27 the
  // route is missing (`panel.unsupported`), and the tab stays as it was: the grid alone.
  const panel = useVenueServicesPanel({
    collectiveId: collective.id,
    collectiveName: collective.name,
    enabled: collective.isHost,
    initialVenueId: oneParam(params.venue),
    initialFilter: oneParam(params.filter) === 'suggested' ? 'suggested' : null,
  });
  // A member gets the host's grid over its own calendars and its copies of the page's services
  // (web 2026-11-05); the host, every venue's calendars and its own services.
  const ownCalendars = useOwnCollectiveCalendars(collective.id, !collective.isHost);
  const gridGroups = useMemo(
    () => (collective.isHost ? groups : ownCalendars.data ? [ownCalendars.data] : []),
    [collective.isHost, groups, ownCalendars.data],
  );
  const gridServices = useMemo(
    () => (collective.isHost ? services : services.filter((s) => s.collective?.role === 'replica')),
    [collective.isHost, services],
  );
  const grid = useServicesGrid({
    collectiveId: collective.id,
    collectiveName: collective.name,
    services: gridServices,
    groups: gridGroups,
    viewer: collective.isHost ? 'host' : 'member',
    hostName: collective.hostVenueName,
  });
  // `?choose={venueId}` opens straight on that venue's calendars (What needs you on Services).
  const chooseVenueId = oneParam(params.choose);
  const chooseHandled = useRef(false);
  const focusVenue = grid.focusVenue;
  useEffect(() => {
    if (!chooseVenueId || chooseHandled.current) return;
    if (!groups.some((g) => g.venue_id === chooseVenueId)) return;
    chooseHandled.current = true;
    focusVenue(chooseVenueId);
  }, [chooseVenueId, groups, focusVenue]);
  const currencySymbol = CURRENCY_SYMBOL[(venue?.currency ?? 'GBP').toUpperCase()] ?? '£';

  const todos = useMemo(
    () => buildCollectiveTodos({ isHost: collective.isHost, services, calendarGroups: groups }),
    [collective.isHost, services, groups],
  );

  const venueRows = useMemo<VenueRow[]>(() => {
    const named = namedMembers(entry?.members ?? []);
    return (entry?.members ?? [])
      .filter((m) => m.status === 'active' || m.status === 'invited')
      .map((m) => ({
        venue_id: m.venueId,
        venue_name: m.venueName,
        status: m.status as 'active' | 'invited',
        is_host: m.venueId === entry?.hostVenueId,
        also_runs: m.alsoRuns ?? null,
        lapsed: m.lapsed === true,
        // What staff in the collective call each business, when two share a name (web 2026-11-05).
        ...(typeof m.ownName === 'string'
          ? {
              own_name: m.ownName,
              name_in_collective: m.nameInCollective ?? null,
              shares_name: sharesNameInCollective(named, m.venueId),
            }
          : {}),
      }));
  }, [entry]);

  // Update now says what it did either way (web `retryVenue`, CQ-11): up to date, still updating,
  // or why that venue could not be updated.
  const onRetry = (venueId: string) => {
    const venueName = groups.find((g) => g.venue_id === venueId)?.venue_name ?? 'That business';
    retry.mutate(venueId, {
      onSuccess: (data) => {
        const outcome = retryOutcome(data?.collective_sync, venueName);
        if (outcome.state === 'done') toast.success(outcome.text);
        else if (outcome.state === 'pending') toast.info(outcome.text);
        else toast.error(outcome.text);
      },
      onError: (err) => toast.error(err instanceof ApiError ? err.message : areaCopy('ov.venue.retryError')),
    });
  };

  const tabs: { value: AreaTab; label: string }[] = [
    { value: 'services', label: areaCopy('ov.tab.overview') },
    // Classes, events and resources listed on the combined page (web 2026-09-21, plan §4.3).
    // 'Classes, events & resources' on the web; shorter so the tab stays readable on a phone.
    { value: 'listings', label: 'Classes & more' },
    ...(collective.isHost ? [{ value: 'venues' as const, label: areaCopy('ov.tab.venues') }] : []),
    ...(showClientsTab || tab === 'clients' ? [{ value: 'clients' as const, label: clientSharingCopy('cs.tab.label') }] : []),
    { value: 'history', label: areaCopy('ov.tab.history') },
    // Every setting that applies to the collective (card-on-file plan §21, D27).
    { value: 'settings', label: settingsCopy('set.tab') },
  ];

  const pendingHost = entry?.pendingHost ?? null;
  const showVenueServices = collective.isHost && servicesView === 'venues' && !panel.unsupported;

  return (
    <Screen scroll={false} padded={false}>
      {header}
      <View style={styles.flex1}>
        <ScrollView
          style={styles.flex1}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        >
          <View style={styles.intro}>
            <Text variant="heading">{collective.name}</Text>
            <Text variant="bodySmall" tone="secondary">
              {areaCopy('ov.subtitle')}
            </Text>
            {/* The combined page's look, address, embed code and QR code live on the Booking
                page screen, which opens on the combined page while the collective is live
                (web 4a05756e). */}
            <Button
              label={areaCopy('ov.bookingPageSettings')}
              variant="secondary"
              size="sm"
              style={styles.bookingPageLink}
              onPress={() => router.push('/manage/booking-page' as Href)}
            />
          </View>

          {pendingHost && entry && pendingHost.venueId === entry.myVenueId && !pendingHost.transferAt ? (
            <HostingRequestBanner
              collectiveId={collective.id}
              collectiveName={collective.name}
              hostName={collective.hostVenueName}
            />
          ) : null}
          {entry?.pausedAt ? (
            <PausedHostingBanner
              collectiveId={collective.id}
              collectiveName={collective.name}
              formerHostName={collective.hostVenueName}
            />
          ) : null}
          {/* A paused page has its own banner; otherwise say whose calendars a lapsed plan took off it. */}
          {entry && !entry.pausedAt ? (
            <LapsedVenuesNotice collectiveName={collective.name} myVenueId={entry.myVenueId} members={entry.members} />
          ) : null}
          {/* Two businesses here share a name: ask for names staff will recognise (web 2026-11-05). */}
          {entry ? (
            <CollectiveNameNotice
              collectiveId={collective.id}
              collectiveName={collective.name}
              isHost={collective.isHost}
              myVenueId={entry.myVenueId}
              members={entry.members}
              onOpenVenues={() => {
                setHistoryVenueId(null);
                setTab('venues');
              }}
            />
          ) : null}
          {/* The host asked whether to use this venue's same-named service (web plan L13). */}
          {!collective.isHost ? <AdoptionRequestsCard collectiveId={collective.id} /> : null}
          {/* A venue invited to the collective held up by a link this one set to less than full
              access (web CollectiveLinkTodos, 2026-10-28). Nothing shows otherwise. */}
          <LinkTodosCard clientSharing={sharingTodos} />

          <SectionPicker<AreaTab>
            options={tabs}
            value={tab}
            onChange={(next) => {
              if (next !== 'history') setHistoryVenueId(null);
              setTab(next);
            }}
          />

          {tab === 'services' ? (
            <>
              <VenueHealthCards
                groups={groups}
                onRetry={onRetry}
                retryingVenueId={retry.isPending ? (retry.variables ?? null) : null}
                canRetry={collective.isHost}
                // Members whose plan has lapsed: their cards say their calendars are hidden, as the notice does.
                lapsedVenueIds={
                  new Set((entry?.members ?? []).filter((m) => m.status === 'active' && m.lapsed).map((m) => m.venueId))
                }
                myVenueId={entry?.myVenueId ?? null}
              />
              {/* What needs you opens what it is about on the page's grid, never behind Every venue's
                  services, and a venue's row goes straight to its calendars (CQ-10.7). */}
              <TodoStrip
                todos={todos}
                onRetry={onRetry}
                onOpenService={(id) => {
                  // A member's grid is its only view; the host's may be showing every venue's services.
                  if (collective.isHost) setServicesView('page');
                  grid.setOpenServiceId(id);
                }}
                onOpenVenue={(id) => {
                  setServicesView('page');
                  grid.focusVenue(id);
                }}
                onSwitchOn={collective.isHost ? (id) => void grid.switchOn(id) : undefined}
              />
              {collective.isHost && panel.supported ? (
                <SuggestionsReviewCard
                  collectiveId={collective.id}
                  collectiveName={collective.name}
                  currencySymbol={currencySymbol}
                  onReview={() => {
                    panel.reviewSuggestions();
                    setServicesView('venues');
                  }}
                />
              ) : null}
              {/* Hidden only once the server is known not to have every venue's services. */}
              {collective.isHost && !panel.unsupported ? (
                <Segmented<ServicesView>
                  options={[
                    { value: 'page', label: areaCopy('vs.view.page') },
                    { value: 'venues', label: areaCopy('vs.view.venues') },
                  ]}
                  value={servicesView}
                  onChange={setServicesView}
                />
              ) : null}
              {!collective.isHost ? (
                <>
                  <MemberSuggestPanel
                    collectiveId={collective.id}
                    collectiveName={collective.name}
                    hostName={collective.hostVenueName}
                    currencySymbol={currencySymbol}
                  />
                  {/* One section: the host's grid, with this venue's own calendars (web 2026-11-05). */}
                  <View style={styles.memberGrid}>
                    <Text variant="label">
                      {areaCopy('svc.member.section.fromHostTitle', {
                        host: collective.hostVenueName,
                        collective: collective.name,
                      })}{' '}
                      <Text variant="bodySmall" tone="muted">{`(${gridServices.length})`}</Text>
                    </Text>
                    <Text variant="caption" tone="secondary">
                      {areaCopy('svc.member.chooseHere')}
                    </Text>
                    {ownCalendars.isError ? (
                      <Text variant="bodySmall" tone="danger">
                        Could not load your calendars. Pull down to try again.
                      </Text>
                    ) : ownCalendars.data ? (
                      <ServicesGridList grid={grid} currencySymbol={currencySymbol} />
                    ) : (
                      <Text variant="bodySmall" tone="muted">
                        Loading your calendars…
                      </Text>
                    )}
                  </View>
                  <LeaveCollectiveCard
                    collectiveId={collective.id}
                    collectiveName={collective.name}
                    hostName={collective.hostVenueName}
                    // The sheet says "You left {collective}."; Venue collectives shows the review.
                    onLeft={() => router.replace('/collectives' as Href)}
                  />
                </>
              ) : showVenueServices ? (
                <VenueServicesList panel={panel} currencySymbol={currencySymbol} />
              ) : (
                <ServicesGridList grid={grid} currencySymbol={currencySymbol} />
              )}
            </>
          ) : null}

          {tab === 'venues' && collective.isHost ? (
            <VenuesPanel
              collectiveId={collective.id}
              collectiveName={collective.name}
              venues={venueRows}
              groups={groups}
              serviceModel={entry?.serviceModel}
              pendingHost={pendingHost}
              onShowHistory={(venueId) => {
                setHistoryVenueId(venueId);
                setTab('history');
              }}
              onEnded={() => router.replace('/collectives' as Href)}
            />
          ) : null}

          {tab === 'clients' ? (
            <ClientsPanel
              collectiveId={collective.id}
              isHost={collective.isHost}
              openBringTogether={openBringTogether}
              onBringTogetherOpened={clearBringTogether}
              openOffer={openOffer}
              onOfferOpened={clearOffer}
            />
          ) : null}

          {tab === 'listings' ? (
            <ListingsPanel collectiveId={collective.id} collectiveName={collective.name} />
          ) : null}

          {tab === 'settings' ? (
            <SettingsPanel
              collectiveId={collective.id}
              onOpenClients={() => {
                setHistoryVenueId(null);
                setTab('clients');
              }}
            />
          ) : null}

          {tab === 'history' ? (
            <HistoryPanel
              key={historyVenueId ?? 'all'}
              collectiveId={collective.id}
              collectiveName={collective.name}
              venues={collective.isHost ? venueRows.map((v) => ({ venue_id: v.venue_id, venue_name: v.venue_name })) : []}
              initialVenueId={historyVenueId}
            />
          ) : null}
        </ScrollView>
        {tab === 'services' && collective.isHost ? (
          showVenueServices ? <VenueServicesBar panel={panel} /> : <ServicesGridBar grid={grid} />
        ) : null}
        {tab === 'services' && !collective.isHost && ownCalendars.data ? <ServicesGridBar grid={grid} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  content: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: spacing['3xl'],
    gap: spacing.md,
  },
  intro: { gap: spacing.xxs },
  memberGrid: { gap: spacing.sm },
  bookingPageLink: { alignSelf: 'flex-start', marginTop: spacing.sm },
});
