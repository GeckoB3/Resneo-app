import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AccountSuspended } from '@/components/auth/AccountSuspended';
import { RestaurantRetired } from '@/components/auth/RestaurantRetired';
import { StaffRequired } from '@/components/auth/StaffRequired';
import { TapToPayIntroduction } from '@/components/payments/TapToPayIntroduction';
import { CardCapabilityReporter } from '@/components/pos/CardCapabilityReporter';
import { CollectRequestPrompt } from '@/components/pos/CollectRequestPrompt';
import { CollectRequestsBanner } from '@/components/pos/CollectRequests';
import { NotificationPermissionAsk } from '@/components/push/NotificationPermissionAsk';
import { PendingPushRouteHandler } from '@/components/push/PendingPushRouteHandler';
import { SiteChoiceOffer } from '@/components/sites/SiteChoiceOffer';
import { LoadingState } from '@/components/ui/LoadingState';
import { createRouteErrorBoundary } from '@/components/ui/RouteErrorBoundary';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { WaitlistAvailabilityBanner } from '@/components/waitlist/WaitlistAvailabilityBanner';
import { useColorScheme } from '@/components/useColorScheme';
import { useRole } from '@/lib/queries/useRole';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useVenue } from '@/lib/queries/useVenue';
import { isRetiredRestaurantVenue } from '@/lib/venue/restaurant-retired';
import { LiveViewerAccessProvider } from '@/providers/ViewerAccessProvider';
import { darkColors, fonts, lightColors } from '@/theme/index';

/**
 * A crash in any signed-in screen without its own boundary: reported (with the screen's path) and
 * shown as the friendly "Try again" screen. See components/ui/RouteErrorBoundary.
 */
export const ErrorBoundary = createRouteErrorBoundary('(app)');

/**
 * Authenticated stack — tabs plus staff gate screens.
 * Uses useStaffMe() when the backend is configured.
 */
export default function AppLayout() {
  // The role now comes from useRole(), which is the same computation this file
  // used to do inline. It moved so that push registration and the venue
  // bootstrap read the SAME answer rather than each deriving their own; three
  // copies of "is this person staff" was two too many. The gate's behaviour is
  // unchanged: 'customer' is what this file used to call 'not_staff', and until
  // the customer route group exists it still lands on <StaffRequired/>.
  const role = useRole();
  const staffQuery = useStaffMe();
  // The same cached bootstrap every screen reads: no extra request.
  const venueQuery = useVenue();
  const colorScheme = useColorScheme();
  const colors = colorScheme === 'dark' ? darkColors : lightColors;

  // Never block the whole app indefinitely on staff/me. If the check can't
  // complete (e.g. the web preview can't reach the API cross-origin, or a slow
  // network), proceed to the app after a short wait rather than hanging on the
  // "Checking staff access…" screen. A genuine non-staff 401 resolves fast and
  // still routes to <StaffRequired/> below.
  const [proceedAnyway, setProceedAnyway] = useState(false);
  useEffect(() => {
    if (role !== 'loading') {
      return;
    }
    const timer = setTimeout(() => setProceedAnyway(true), 5000);
    return () => clearTimeout(timer);
  }, [role]);

  // Render the staff-required screen INLINE (not a redirect into this same gated
  // stack, which infinite-loops). A 401 from staff/me lands here; "Try again"
  // refetches in case the venue API was mid-deploy. This one DOES replace the
  // Stack: it is a terminal state, nothing navigates out of it, and mounting the
  // tabs behind it would fire a burst of doomed 401s for a non-staff user.
  if (role === 'customer') {
    return (
      <StaffRequired
        onRetry={() => void staffQuery.refetch()}
        retrying={staffQuery.isFetching}
      />
    );
  }

  // ResNeo suspended this account (web Compliance tab). Every change would be refused with 403
  // VENUE_SUSPENDED, so the screens are not offered. Terminal like the staff gate above, so it
  // replaces the Stack; "Check again" refetches in case the suspension was lifted.
  if (venueQuery.data?.account_suspended === true) {
    return (
      <AccountSuspended
        venueName={venueQuery.data.name ?? null}
        onRetry={() => void venueQuery.refetch()}
        retrying={venueQuery.isFetching}
      />
    );
  }

  // A venue still set up for the retired restaurant product (table bookings, 27 November 2026)
  // sees a plain message, as on the web dashboard. Terminal like the gates above.
  if (isRetiredRestaurantVenue(venueQuery.data)) {
    return <RestaurantRetired venueName={venueQuery.data?.name ?? null} />;
  }

  // The transient staff check, by contrast, COVERS the Stack instead of replacing
  // it. Unmounting a navigator makes every router.push() taken during the gap
  // resolve against the parent navigator instead — the degenerate push that fed
  // the 2026-08-16 crash loop (see lib/push/pendingNotificationRoute.ts).
  const checkingStaffAccess = role === 'loading' && !proceedAnyway;

  return (
    // Who is looking (web roles plan A2): hidden client contacts and the export switch, for every
    // screen in the staff app.
    <LiveViewerAccessProvider>
    <View style={{ flex: 1 }}>
      {/* Offline, on every staff screen (AP-7): booking detail, Checkout and New booking too, not
          only the four tabs. It clears the status bar itself. */}
      <OfflineBanner />
      {/* Everything below reads its safe area from here, so while the banner shows, the screens'
          own top inset (a native header's included) is not counted twice. The same metrics as the
          root's otherwise. */}
      <SafeAreaProvider style={styles.flex}>
      {/* Cross-dashboard waitlist open-slot alerts (renders null unless in staff_choose mode with a match). */}
      <WaitlistAvailabilityBanner />
      {/* POS app step 2: a sale the web till sent to this phone (renders nothing without POS), and
          what this phone can do with a card, sent with its push registration (plan §4.36). */}
      <CollectRequestsBanner />
      {/* The same, offered at once when the push arrives while the app is open. */}
      <CollectRequestPrompt />
      <CardCapabilityReporter />
      <Stack
      screenOptions={{
        headerShown: false,
        // Themed, Inter-set headers — match the tab screens (system default otherwise).
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 17 },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
      }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="availability/calendars"
        options={{
          headerShown: true,
          title: 'Calendars',
        }}
      />
      <Stack.Screen
        name="booking/[id]"
        options={{
          headerShown: true,
          title: 'Booking',
        }}
      />
      <Stack.Screen
        name="booking/new"
        options={{
          // No native header: it cost the first step a row of two icons. The
          // route draws its own chrome (the booking-type tabs and the close on
          // one line) and each flow its own inline Back.
          headerShown: false,
          // Present from the "+" FAB as a modal sheet the staff can swipe to dismiss.
          presentation: 'modal',
        }}
      />
      {/* Checkout (POS app step 1). Reachable only from POS surfaces, which exist only when the
          venue's pos_enabled is on; each screen also says so itself if opened without it. */}
      <Stack.Screen
        name="checkout/index"
        options={{
          headerShown: true,
          title: 'Checkout',
        }}
      />
      <Stack.Screen
        name="checkout/[id]"
        options={{
          headerShown: true,
          title: 'Sale',
        }}
      />
      {/* Every sale with a search, one tap from Checkout home (Part 2 mock-up 5). */}
      <Stack.Screen
        name="checkout/all-sales"
        options={{
          headerShown: true,
          title: 'All sales',
        }}
      />
      {/* The till and cash-up (POS app step 3), from the Till card on Checkout and the cash-up
          reminder push; end of day for admins and see_expected_cash. */}
      <Stack.Screen
        name="checkout/till"
        options={{
          headerShown: true,
          title: 'Till and cash-up',
        }}
      />
      <Stack.Screen
        name="checkout/end-of-day"
        options={{
          headerShown: true,
          title: 'End of day',
        }}
      />
      {/* A sale sent from the web till to this phone (POS app step 2), opened from its push, the
          banner or Today's "Waiting for you". */}
      <Stack.Screen
        name="checkout/collect/[paymentId]"
        options={{
          headerShown: true,
          title: 'Payment',
        }}
      />
      {/* Products and stock (POS app step 4), from its tile in More at POS venues. */}
      <Stack.Screen
        name="stock/index"
        options={{
          headerShown: true,
          title: 'Products and stock',
        }}
      />
      <Stack.Screen
        name="stock/product/[id]"
        options={{
          headerShown: true,
          title: 'Product',
        }}
      />
      {/* Treatment records (web plan §9): a pushed screen, so it never opens over the booking sheet. */}
      <Stack.Screen
        name="treatment-record/[id]"
        options={{
          headerShown: true,
          title: 'Treatment record',
        }}
      />
      <Stack.Screen
        name="stock/purchase-order/[id]"
        options={{
          headerShown: true,
          title: 'Purchase order',
        }}
      />
      <Stack.Screen
        name="stock/stocktake/[id]"
        options={{
          headerShown: true,
          title: 'Stocktake',
        }}
      />
      {/* Online orders (POS app step 5), from the Orders tile in More and the shop_order_new push. */}
      <Stack.Screen
        name="orders/index"
        options={{
          headerShown: true,
          title: 'Orders',
        }}
      />
      <Stack.Screen
        name="orders/[id]"
        options={{
          headerShown: true,
          title: 'Order',
        }}
      />
      <Stack.Screen
        name="client/[id]"
        options={{
          headerShown: true,
          title: 'Client',
        }}
      />
      {/* Shared client lists (web 2026-11-15): the screen sets its own title, "Clients to check". */}
      <Stack.Screen
        name="client/check"
        options={{
          headerShown: true,
          title: 'Clients to check',
        }}
      />
      <Stack.Screen
        name="staff-required"
        options={{
          headerShown: true,
          title: 'Staff access',
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="linked-venues/index"
        options={{
          headerShown: true,
          title: 'Linked businesses',
        }}
      />
      <Stack.Screen
        name="linked-venues/[id]"
        options={{
          headerShown: true,
          title: 'Linked business',
        }}
      />
      <Stack.Screen
        name="work-together/index"
        options={{
          headerShown: true,
          title: 'Work together',
        }}
      />
      <Stack.Screen
        name="work-together/start"
        options={{
          headerShown: true,
          title: 'Share one booking page',
        }}
      />
      <Stack.Screen
        name="collectives/index"
        options={{
          headerShown: true,
          title: 'Collectives',
        }}
      />
      <Stack.Screen
        name="collective-area"
        options={{
          headerShown: true,
          title: 'Manage Collective',
        }}
      />
      <Stack.Screen
        name="collectives/[id]"
        options={{
          headerShown: true,
          title: 'Collective',
        }}
      />
      {/* One login, several sites (web roles plan §6.2c, §6.7): the site picker and All sites. */}
      <Stack.Screen
        name="sites/index"
        options={{
          headerShown: true,
          title: 'Switch site',
        }}
      />
      <Stack.Screen
        name="sites/overview"
        options={{
          headerShown: true,
          title: 'All sites',
        }}
      />
      </Stack>
      {/* Routes a parked notification tap. Lives inside this layout so it can
          only ever push while the (app) navigator is mounted. */}
      <PendingPushRouteHandler />
      {/* One login, several sites (web roles plan §6.2c): after signing in, the
          site picker for someone with more than one site or an invite waiting. */}
      <SiteChoiceOffer ready={!checkingStaffAccess && role === 'staff'} />
      {/* Tap to Pay on iPhone, introduced once to each eligible user (Apple 3.2 /
          6.2). Renders nothing unless it applies; waits out the staff check. */}
      {!checkingStaffAccess ? <TapToPayIntroduction /> : null}
      {/* "Get new bookings and cancellations as they happen" before the notification permission
          question (AP-11). Takes turns with the Tap to Pay introduction and waits out the site picker. */}
      <NotificationPermissionAsk ready={!checkingStaffAccess && role === 'staff'} />
      {checkingStaffAccess ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
          <LoadingState message="Checking staff access…" />
        </View>
      ) : null}
      </SafeAreaProvider>
    </View>
    </LiveViewerAccessProvider>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
});
