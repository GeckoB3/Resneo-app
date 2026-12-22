/**
 * TanStack Query key factory — keeps cache keys consistent across hooks.
 *
 * Auth-scoped keys are scoped by a STABLE per-user id (set via setQueryAuthScope
 * from AuthProvider), NOT the raw access token. The Supabase token rotates on
 * hourly auto-refresh; keying on it orphaned the ENTIRE cache every hour and
 * forced a full refetch of every screen mid-shift (W1.6). Keying on the stable
 * user id keeps the cache warm across refreshes while still isolating users.
 * Before the scope is set (cold start, pre-session) we fall back to the token,
 * and sign-out clears the cache (see AuthProvider) so users never share data.
 *
 * The key builders still take `accessToken` (callers pass it unchanged) — it's
 * used only as the pre-session fallback; the stable scope takes precedence.
 */

// Stable per-user cache scope (the Supabase user id). Set from AuthProvider on
// auth-state change; null when signed out.
let authScope: string | null = null;

/** Set the stable cache scope (the Supabase user id). Call on auth change. */
export function setQueryAuthScope(scope: string | null): void {
  authScope = scope;
}

/**
 * The auth segment for a key: the stable user id when known, else the token.
 * Exported so hooks that hand-assemble a sub-key (rather than using a factory
 * builder) scope consistently and also benefit from W1.6's refresh-stable cache.
 */
export function keyScope(accessToken?: string | null): string | null {
  if (authScope !== null) return authScope;
  return accessToken ?? null;
}

export const queryKeys = {
  all: ['reserveNI'] as const,

  staff: {
    all: () => [...queryKeys.all, 'staff'] as const,
    me: (accessToken?: string | null) =>
      [...queryKeys.staff.all(), 'me', keyScope(accessToken)] as const,
  },

  /**
   * The login's sites (web roles plan §6.2c, §6.7): `GET /api/v1/me/sites` and the All sites
   * overview. About the login, not one site, though like every key the hash still carries the
   * chosen site.
   */
  sites: {
    all: () => [...queryKeys.all, 'sites'] as const,
    me: (accessToken?: string | null) => [...queryKeys.sites.all(), 'me', keyScope(accessToken)] as const,
    overview: (accessToken?: string | null) =>
      [...queryKeys.sites.all(), 'overview', keyScope(accessToken)] as const,
  },

  /**
   * The customer's own account, which is a different surface from `venue`:
   * these routes answer about the caller, never about a venue, and they are
   * scoped server-side from the session rather than by any id we send.
   */
  customer: {
    all: () => [...queryKeys.all, 'customer'] as const,
    profile: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'profile', keyScope(accessToken)] as const,
    home: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'home', keyScope(accessToken)] as const,
    bookings: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'bookings', keyScope(accessToken)] as const,
    booking: (bookingId: string | null, accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'booking', bookingId, keyScope(accessToken)] as const,
    rescheduleOptions: (bookingId: string | null, accessToken?: string | null) =>
      [
        ...queryKeys.customer.all(),
        'rescheduleOptions',
        bookingId,
        keyScope(accessToken),
      ] as const,
    /**
     * The whole visit a booking row belongs to (`GET /api/v1/me/visits/[id]`), its change options
     * for one day, and its cancel preview (web split-visit plan 6.5 to 6.7). Under `customer.all()`,
     * so every customer action that invalidates the area refreshes them too.
     */
    visit: (bookingId: string | null, accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'visit', bookingId, keyScope(accessToken)] as const,
    visitChangeOptions: (bookingId: string | null, date: string | null, accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'visitChangeOptions', bookingId, date, keyScope(accessToken)] as const,
    visitCancelPreview: (bookingId: string | null, accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'visitCancelPreview', bookingId, keyScope(accessToken)] as const,
    /** The group booking a person's row belongs to (`GET /api/v1/me/groups/[id]`, web PUBLIC-19). */
    group: (bookingId: string | null, accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'group', bookingId, keyScope(accessToken)] as const,
    waitlist: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'waitlist', keyScope(accessToken)] as const,
    payments: (bookingId: string | null, accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'payments', bookingId, keyScope(accessToken)] as const,
    cards: (venueId: string | null, accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'cards', venueId, keyScope(accessToken)] as const,
    venues: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'venues', keyScope(accessToken)] as const,
    memberships: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'memberships', keyScope(accessToken)] as const,
    credits: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'credits', keyScope(accessToken)] as const,
    courses: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'courses', keyScope(accessToken)] as const,
    recurring: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'recurring', keyScope(accessToken)] as const,
    /** `GET /api/v1/me/loyalty`: the customer's loyalty stamp cards (POS Pass LC). */
    loyalty: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'loyalty', keyScope(accessToken)] as const,
    /** Gift vouchers and account credit (`GET /api/v1/me/stored-value`). */
    storedValue: (accessToken?: string | null) =>
      [...queryKeys.customer.all(), 'storedValue', keyScope(accessToken)] as const,
    /** Public appointment slots for a reschedule. Not scoped to the caller. */
    slots: (venueId: string | null, date: string | null, serviceId: string | null, practitionerId: string | null) =>
      [...queryKeys.customer.all(), 'slots', venueId, date, serviceId, practitionerId] as const,
  },

  venue: {
    all: () => [...queryKeys.all, 'venue'] as const,
    bootstrap: (accessToken?: string | null) =>
      [...queryKeys.venue.all(), 'bootstrap', keyScope(accessToken)] as const,
  },

  dashboard: {
    all: () => [...queryKeys.all, 'dashboard'] as const,
    home: (accessToken?: string | null) =>
      [...queryKeys.dashboard.all(), 'home', keyScope(accessToken)] as const,
    today: (accessToken?: string | null, date?: string) =>
      [...queryKeys.dashboard.all(), 'today', keyScope(accessToken), date ?? null] as const,
  },

  waitlist: {
    all: () => [...queryKeys.all, 'waitlist'] as const,
    list: (accessToken?: string | null, kind?: string | null) =>
      [...queryKeys.waitlist.all(), keyScope(accessToken), kind ?? null] as const,
  },

  notifications: {
    all: () => [...queryKeys.all, 'notifications'] as const,
    list: (accessToken?: string | null) =>
      [...queryKeys.notifications.all(), keyScope(accessToken)] as const,
  },

  /** The Today screen's "Fees to charge" card (web Docs/fees-to-charge-plan.md). */
  feesToCharge: {
    all: () => [...queryKeys.all, 'fees-to-charge'] as const,
    list: (accessToken?: string | null) =>
      [...queryKeys.feesToCharge.all(), keyScope(accessToken)] as const,
  },

  /** The Today screen's "waiting for payment" card (web Docs/deposit-handling-review-plan.md DH3). */
  depositsWaiting: {
    all: () => [...queryKeys.all, 'deposits-waiting'] as const,
    list: (accessToken?: string | null) =>
      [...queryKeys.depositsWaiting.all(), keyScope(accessToken)] as const,
  },

  /** The bell's Bookings tab (web booking-activity plan, BA2). */
  bookingActivity: {
    all: () => [...queryKeys.all, 'booking-activity'] as const,
    list: (accessToken: string | null | undefined, kind: string, mine: boolean) =>
      [...queryKeys.bookingActivity.all(), keyScope(accessToken), kind, mine] as const,
  },

  services: {
    all: () => [...queryKeys.all, 'services'] as const,
    list: (accessToken?: string | null) =>
      [...queryKeys.services.all(), keyScope(accessToken)] as const,
  },

  /** GET /api/venue/services-setup: is "Set up with AI" offered (web 2026-09-23)? */
  servicesSetup: {
    availability: (accessToken?: string | null) =>
      [...queryKeys.all, 'servicesSetup', 'availability', keyScope(accessToken)] as const,
  },

  team: {
    all: () => [...queryKeys.all, 'team'] as const,
    list: (accessToken?: string | null) =>
      [...queryKeys.team.all(), 'list', keyScope(accessToken)] as const,
    sessionSettings: (accessToken?: string | null) =>
      [...queryKeys.team.all(), 'sessionSettings', keyScope(accessToken)] as const,
  },

  communications: {
    all: () => [...queryKeys.all, 'communications'] as const,
    policies: (accessToken?: string | null) =>
      [...queryKeys.communications.all(), 'policies', keyScope(accessToken)] as const,
  },

  compliance: {
    all: () => [...queryKeys.all, 'compliance'] as const,
    dashboard: (accessToken?: string | null) =>
      [...queryKeys.compliance.all(), 'dashboard', keyScope(accessToken)] as const,
    formLinks: (accessToken?: string | null) =>
      [...queryKeys.compliance.all(), 'formLinks', keyScope(accessToken)] as const,
    booking: (accessToken?: string | null, bookingId?: string | null) =>
      [...queryKeys.compliance.all(), 'booking', keyScope(accessToken), bookingId ?? null] as const,
  },

  /** Treatment records (web plan §9): lists, records, the editor's context, alerts and the switch. */
  treatmentRecords: {
    all: () => [...queryKeys.all, 'treatmentRecords'] as const,
    /** The records list for a booking or a client. */
    list: (accessToken?: string | null, scope?: { bookingId?: string | null; guestId?: string | null }) =>
      [
        ...queryKeys.treatmentRecords.all(),
        'list',
        keyScope(accessToken),
        scope?.bookingId ?? null,
        scope?.guestId ?? null,
      ] as const,
    detail: (accessToken?: string | null, recordId?: string | null) =>
      [...queryKeys.treatmentRecords.all(), 'detail', keyScope(accessToken), recordId ?? null] as const,
    context: (accessToken?: string | null, scope?: { bookingId?: string | null; guestId?: string | null }) =>
      [
        ...queryKeys.treatmentRecords.all(),
        'context',
        keyScope(accessToken),
        scope?.bookingId ?? null,
        scope?.guestId ?? null,
      ] as const,
    versions: (accessToken?: string | null, recordId?: string | null) =>
      [...queryKeys.treatmentRecords.all(), 'versions', keyScope(accessToken), recordId ?? null] as const,
    suggestions: (accessToken?: string | null, ownerVenueId?: string | null) =>
      [...queryKeys.treatmentRecords.all(), 'suggestions', keyScope(accessToken), ownerVenueId ?? null] as const,
    alerts: (accessToken?: string | null, guestId?: string | null, withRemoved = false) =>
      [...queryKeys.treatmentRecords.all(), 'alerts', keyScope(accessToken), guestId ?? null, withRemoved] as const,
    switchState: (accessToken?: string | null) =>
      [...queryKeys.treatmentRecords.all(), 'switch', keyScope(accessToken)] as const,
    eraseCounts: (accessToken?: string | null, guestId?: string | null) =>
      [...queryKeys.treatmentRecords.all(), 'eraseCounts', keyScope(accessToken), guestId ?? null] as const,
  },

  addonGroups: {
    all: () => [...queryKeys.all, 'addonGroups'] as const,
    list: (accessToken?: string | null) =>
      [...queryKeys.addonGroups.all(), keyScope(accessToken)] as const,
  },

  /** GET /api/venue/follow-on-groups (follow-on plan 7.2). */
  followOnGroups: {
    all: () => [...queryKeys.all, 'followOnGroups'] as const,
    list: (accessToken?: string | null) =>
      [...queryKeys.followOnGroups.all(), keyScope(accessToken)] as const,
  },

  reports: {
    all: () => [...queryKeys.all, 'reports'] as const,
    /**
     * The Overview and Clients payload, per range, per calendar (null: the whole venue), per business
     * (`all` for everyone together) and per comparison.
     */
    range: (
      accessToken?: string | null,
      from?: string | null,
      to?: string | null,
      calendarId?: string | null,
      business?: string | null,
      compare?: string | null,
    ) =>
      [
        ...queryKeys.reports.all(),
        keyScope(accessToken),
        from ?? null,
        to ?? null,
        calendarId ?? null,
        business ?? null,
        compare ?? null,
      ] as const,
    /**
     * The salon measures and the Team tab (release 2, `GET /api/venue/reports/measures`), per range,
     * calendar, business and comparison, like `range`.
     */
    measures: (
      accessToken?: string | null,
      from?: string | null,
      to?: string | null,
      calendarId?: string | null,
      business?: string | null,
      compare?: string | null,
    ) =>
      [
        ...queryKeys.reports.all(),
        'measures',
        keyScope(accessToken),
        from ?? null,
        to ?? null,
        calendarId ?? null,
        business ?? null,
        compare ?? null,
      ] as const,
    /** The calendars Reports can be filtered by (`GET /api/venue/reports/calendars`). */
    calendars: (accessToken?: string | null) =>
      [...queryKeys.reports.all(), 'calendars', keyScope(accessToken)] as const,
    /** Booked revenue (web #191): keyed on the resolved query string. */
    bookedRevenue: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.reports.all(), 'booked-revenue', keyScope(accessToken), query ?? null] as const,
    /** New bookings (web 2026-09-18): keyed on the resolved query string. */
    newBookings: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.reports.all(), 'new-bookings', keyScope(accessToken), query ?? null] as const,
    /** SMS usage (web 2026-12-04): keyed on the resolved query string. */
    smsUsage: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.reports.all(), 'sms-usage', keyScope(accessToken), query ?? null] as const,
    /** How many rows a data export covers, before it is downloaded. */
    exportCount: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.reports.all(), 'export-count', keyScope(accessToken), query ?? null] as const,
  },

  /**
   * Checkout (POS). Only venues with `pos_enabled` ever fill these (lib/pos/pos-enabled.ts).
   * Reports' Takings and Sales sit here too, so one invalidation after a payment or refund
   * refreshes every POS figure.
   */
  pos: {
    all: () => [...queryKeys.all, 'pos'] as const,
    bootstrap: (accessToken?: string | null) => [...queryKeys.pos.all(), 'bootstrap', keyScope(accessToken)] as const,
    catalogue: (accessToken?: string | null) => [...queryKeys.pos.all(), 'catalogue', keyScope(accessToken)] as const,
    queue: (accessToken?: string | null, date?: string | null) =>
      [...queryKeys.pos.all(), 'queue', keyScope(accessToken), date ?? null] as const,
    sales: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'sales', keyScope(accessToken), query ?? null] as const,
    sale: (accessToken?: string | null, saleId?: string | null) =>
      [...queryKeys.pos.all(), 'sale', keyScope(accessToken), saleId ?? null] as const,
    reportAccess: (accessToken?: string | null) => [...queryKeys.pos.all(), 'report-access', keyScope(accessToken)] as const,
    /** What "Take an amount" offers here (UX audit MO-2). */
    takeAmount: (accessToken?: string | null) => [...queryKeys.pos.all(), 'take-amount', keyScope(accessToken)] as const,
    /** "Needs your attention" on Checkout: the venue's open alerts, admins only. */
    alerts: (accessToken?: string | null) => [...queryKeys.pos.all(), 'alerts', keyScope(accessToken)] as const,
    /** Pass V: the venue's gift voucher settings, and one client's credit and vouchers (never a code). */
    voucherSettings: (accessToken?: string | null) => [...queryKeys.pos.all(), 'voucher-settings', keyScope(accessToken)] as const,
    storedValue: (accessToken?: string | null, guestId?: string | null) =>
      [...queryKeys.pos.all(), 'stored-value', keyScope(accessToken), guestId ?? null] as const,
    takings: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'takings', keyScope(accessToken), query ?? null] as const,
    salesReport: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'sales-report', keyScope(accessToken), query ?? null] as const,
    /** App step 2: card payments. */
    readers: (accessToken?: string | null) => [...queryKeys.pos.all(), 'readers', keyScope(accessToken)] as const,
    payLinks: (accessToken?: string | null, saleId?: string | null) =>
      [...queryKeys.pos.all(), 'pay-links', keyScope(accessToken), saleId ?? null] as const,
    guestCards: (accessToken?: string | null, guestId?: string | null) =>
      [...queryKeys.pos.all(), 'guest-cards', keyScope(accessToken), guestId ?? null] as const,
    collectRequests: (accessToken?: string | null) => [...queryKeys.pos.all(), 'collect-requests', keyScope(accessToken)] as const,
    collectPhones: (accessToken?: string | null) => [...queryKeys.pos.all(), 'collect-phones', keyScope(accessToken)] as const,
    payouts: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'payouts', keyScope(accessToken), query ?? null] as const,
    payoutDetail: (accessToken?: string | null, query?: string | null, payoutId?: string | null) =>
      [...queryKeys.pos.all(), 'payout-detail', keyScope(accessToken), query ?? null, payoutId ?? null] as const,
    /** App step 4 (Pass 4): products at the till, a client's purchases, and products and stock. */
    productSearch: (accessToken?: string | null, q?: string | null) =>
      [...queryKeys.pos.all(), 'product-search', keyScope(accessToken), q ?? null] as const,
    purchases: (accessToken?: string | null, guestId?: string | null) =>
      [...queryKeys.pos.all(), 'purchases', keyScope(accessToken), guestId ?? null] as const,
    retailProducts: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'retail-products', keyScope(accessToken), query ?? null] as const,
    retailProduct: (accessToken?: string | null, productId?: string | null) =>
      [...queryKeys.pos.all(), 'retail-product', keyScope(accessToken), productId ?? null] as const,
    retailNamed: (accessToken?: string | null, kind?: string | null) =>
      [...queryKeys.pos.all(), 'retail-named', keyScope(accessToken), kind ?? null] as const,
    stockLevels: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'stock-levels', keyScope(accessToken), query ?? null] as const,
    movements: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'movements', keyScope(accessToken), query ?? null] as const,
    stocktakes: (accessToken?: string | null) => [...queryKeys.pos.all(), 'stocktakes', keyScope(accessToken)] as const,
    stocktake: (accessToken?: string | null, id?: string | null) =>
      [...queryKeys.pos.all(), 'stocktake', keyScope(accessToken), id ?? null] as const,
    /** Pass LC: a sale's rewards, a client's loyalty card, and this person's own figures. */
    saleRewards: (accessToken?: string | null, saleId?: string | null) =>
      [...queryKeys.pos.all(), 'sale-rewards', keyScope(accessToken), saleId ?? null] as const,
    loyaltyCard: (accessToken?: string | null, guestId?: string | null) =>
      [...queryKeys.pos.all(), 'loyalty-card', keyScope(accessToken), guestId ?? null] as const,
    myCommission: (accessToken?: string | null, period?: string | null) =>
      [...queryKeys.pos.all(), 'my-commission', keyScope(accessToken), period ?? null] as const,
    /** App step 5 (Pass 6a): online orders. */
    shopOrders: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'shop-orders', keyScope(accessToken), query ?? null] as const,
    shopOrdersBadge: (accessToken?: string | null) => [...queryKeys.pos.all(), 'shop-orders-badge', keyScope(accessToken)] as const,
    shopOrder: (accessToken?: string | null, id?: string | null) =>
      [...queryKeys.pos.all(), 'shop-order', keyScope(accessToken), id ?? null] as const,
    /** App step 4b (Pass 5): suppliers, purchase orders and the product picker. */
    suppliers: (accessToken?: string | null) => [...queryKeys.pos.all(), 'suppliers', keyScope(accessToken)] as const,
    purchaseOrders: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'purchase-orders', keyScope(accessToken), query ?? null] as const,
    purchaseOrder: (accessToken?: string | null, id?: string | null) =>
      [...queryKeys.pos.all(), 'purchase-order', keyScope(accessToken), id ?? null] as const,
    variantPicker: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.pos.all(), 'variant-picker', keyScope(accessToken), query ?? null] as const,
    /** App step 3 (Pass 3): till sessions, cash tips waiting, and end of day. */
    tillSessions: (accessToken?: string | null) => [...queryKeys.pos.all(), 'till-sessions', keyScope(accessToken)] as const,
    tillSession: (accessToken?: string | null, sessionId?: string | null) =>
      [...queryKeys.pos.all(), 'till-session', keyScope(accessToken), sessionId ?? null] as const,
    cashTipsDue: (accessToken?: string | null) => [...queryKeys.pos.all(), 'cash-tips-due', keyScope(accessToken)] as const,
    endOfDay: (accessToken?: string | null, date?: string | null) =>
      [...queryKeys.pos.all(), 'end-of-day', keyScope(accessToken), date ?? null] as const,
  },

  /**
   * Switching Checkout and its extras on and off (POS Part 5): `GET /api/venue/feature-switches`,
   * admins only. Outside `pos`, because it is read while Checkout is off.
   */
  posSwitches: {
    all: () => [...queryKeys.all, 'pos-switches'] as const,
    state: (accessToken?: string | null) => [...queryKeys.posSwitches.all(), 'state', keyScope(accessToken)] as const,
  },

  /**
   * Commission splits (`/api/venue/commission/*`, 2026-10-14): team rates and settings, splits with
   * other businesses, their statements, and both reports. Outside `pos`, because none of it needs
   * Checkout on. Every write invalidates the whole namespace.
   */
  commissionSplits: {
    all: () => [...queryKeys.all, 'commission-splits'] as const,
    settings: (accessToken?: string | null) =>
      [...queryKeys.commissionSplits.all(), 'settings', keyScope(accessToken)] as const,
    splits: (accessToken?: string | null) =>
      [...queryKeys.commissionSplits.all(), 'splits', keyScope(accessToken)] as const,
    preview: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.commissionSplits.all(), 'preview', keyScope(accessToken), query ?? null] as const,
    statements: (accessToken?: string | null, splitId?: string | null) =>
      [...queryKeys.commissionSplits.all(), 'statements', keyScope(accessToken), splitId ?? null] as const,
    teamReport: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.commissionSplits.all(), 'team-report', keyScope(accessToken), query ?? null] as const,
    teamLines: (accessToken?: string | null, query?: string | null, personKey?: string | null) =>
      [...queryKeys.commissionSplits.all(), 'team-lines', keyScope(accessToken), query ?? null, personKey ?? null] as const,
    splitsReport: (accessToken?: string | null, query?: string | null) =>
      [...queryKeys.commissionSplits.all(), 'splits-report', keyScope(accessToken), query ?? null] as const,
    splitLines: (accessToken?: string | null, query?: string | null, splitId?: string | null) =>
      [...queryKeys.commissionSplits.all(), 'split-lines', keyScope(accessToken), query ?? null, splitId ?? null] as const,
  },

  referrals: {
    all: () => [...queryKeys.all, 'referrals'] as const,
    dashboard: (accessToken?: string | null) =>
      [...queryKeys.referrals.all(), 'dashboard', keyScope(accessToken)] as const,
  },

  availabilityManage: {
    all: () => [...queryKeys.all, 'availabilityManage'] as const,
    blocks: (accessToken?: string | null, from?: string | null, to?: string | null) =>
      [...queryKeys.availabilityManage.all(), 'blocks', keyScope(accessToken), from ?? null, to ?? null] as const,
    leave: (accessToken?: string | null, from?: string | null, to?: string | null) =>
      [...queryKeys.availabilityManage.all(), 'leave', keyScope(accessToken), from ?? null, to ?? null] as const,
    /** `/api/venue/calendar-amended-hours` runs in a window, optionally for one calendar (web #187). */
    amendedHours: (
      accessToken?: string | null,
      from?: string | null,
      to?: string | null,
      practitionerId?: string | null,
    ) =>
      [
        ...queryKeys.availabilityManage.all(),
        'amendedHours',
        keyScope(accessToken),
        from ?? null,
        to ?? null,
        practitionerId ?? null,
      ] as const,
  },

  bookings: {
    all: () => [...queryKeys.all, 'bookings'] as const,
    list: (accessToken?: string | null, date?: string | null) =>
      [...queryKeys.bookings.all(), 'list', keyScope(accessToken), date ?? null] as const,
    range: (accessToken?: string | null, from?: string | null, to?: string | null) =>
      [
        ...queryKeys.bookings.all(),
        'range',
        keyScope(accessToken),
        from ?? null,
        to ?? null,
      ] as const,
    detail: (accessToken?: string | null, bookingId?: string | null) =>
      [
        ...queryKeys.bookings.all(),
        'detail',
        keyScope(accessToken),
        bookingId ?? null,
      ] as const,
    groupVisit: (
      accessToken?: string | null,
      groupBookingId?: string | null,
      /** A partner venue's visit is read across the link (web #187). */
      ownerVenueId?: string | null,
    ) =>
      [
        ...queryKeys.bookings.all(),
        'groupVisit',
        keyScope(accessToken),
        groupBookingId ?? null,
        ownerVenueId ?? null,
      ] as const,
  },

  guests: {
    all: () => [...queryKeys.all, 'guests'] as const,
    list: (accessToken?: string | null, params?: Record<string, unknown>) =>
      [
        ...queryKeys.guests.all(),
        'list',
        keyScope(accessToken),
        params ?? null,
      ] as const,
    detail: (
      accessToken?: string | null,
      guestId?: string | null,
      bookingHistoryLimit?: number,
    ) =>
      [
        ...queryKeys.guests.all(),
        'detail',
        keyScope(accessToken),
        guestId ?? null,
        bookingHistoryLimit ?? null,
      ] as const,
    timeline: (accessToken?: string | null, guestId?: string | null) =>
      [...queryKeys.guests.all(), 'timeline', keyScope(accessToken), guestId ?? null] as const,
    /** Blocked from booking online (web 2026-11-19): the blocks, with the Block sheet's preview. */
    block: (accessToken?: string | null, guestId?: string | null, preview = false) =>
      [...queryKeys.guests.all(), 'block', keyScope(accessToken), guestId ?? null, preview] as const,
    /**
     * Erasure requests (web PLAT-30, 2026-12-01): clients who deleted their ResNeo account and
     * asked to be deleted. Under `guests.all()`, so any erase of a client re-reads them too.
     */
    erasureRequestsAll: () => [...queryKeys.guests.all(), 'erasure-requests'] as const,
    erasureRequests: (accessToken?: string | null, guestId?: string | null) =>
      [...queryKeys.guests.erasureRequestsAll(), keyScope(accessToken), guestId ?? null] as const,
  },

  practitioners: {
    all: () => [...queryKeys.all, 'practitioners'] as const,
    list: (
      accessToken?: string | null,
      ownerVenueId?: string | null,
      includeResources = false,
      includeInactive = false,
    ) =>
      [
        ...queryKeys.practitioners.all(),
        'list',
        keyScope(accessToken),
        ownerVenueId ?? null,
        // Resource columns are a different roster, not a filter over the same
        // one — they must not share a cache entry with the staff-assignable list.
        includeResources ? 'with-resources' : 'staff-assignable',
        // Likewise the full roster with paused columns (the Calendars manager).
        includeInactive ? 'with-inactive' : 'active',
      ] as const,
    /** The calendars this person may block: for a staff member, fewer than the roster. */
    blockable: (accessToken?: string | null) =>
      [...queryKeys.practitioners.all(), 'blockable', keyScope(accessToken)] as const,
  },

  schedule: {
    all: () => [...queryKeys.all, 'schedule'] as const,
    range: (accessToken?: string | null, from?: string | null, to?: string | null) =>
      [...queryKeys.schedule.all(), keyScope(accessToken), from ?? null, to ?? null] as const,
  },

  calendar: {
    all: () => [...queryKeys.all, 'calendar'] as const,
    grid: (
      accessToken?: string | null,
      calendarIds?: string | null,
      from?: string | null,
      to?: string | null,
    ) =>
      [
        ...queryKeys.calendar.all(),
        'grid',
        keyScope(accessToken),
        calendarIds ?? null,
        from ?? null,
        to ?? null,
      ] as const,
  },

  appointments: {
    all: () => [...queryKeys.all, 'appointments'] as const,
    catalog: (venueId?: string | null) =>
      [...queryKeys.appointments.all(), 'catalog', venueId ?? null] as const,
    /**
     * Prefix of every {@link queryKeys.appointments.availability} key. Taking a
     * booking invalidates through this rather than through `all()`, which would
     * drag the service CATALOGUE along — that only changes when services or
     * practitioners do, never when a slot is filled.
     */
    availabilityAll: () => [...queryKeys.appointments.all(), 'availability'] as const,
    /** Prefix of every {@link queryKeys.appointments.monthAvailability} key. */
    monthAvailabilityAll: () =>
      [...queryKeys.appointments.all(), 'monthAvailability'] as const,
    availability: (
      accessToken?: string | null,
      date?: string | null,
      serviceId?: string | null,
      practitionerId?: string | null,
      ownerVenueId?: string | null,
      variantId?: string | null,
      addonsKey?: string | null,
      durationMinutes?: number | null,
      excludeBookingId?: string | null,
      /** Staff booking source (`phone` / `walk-in`, SCH-F15); only in the key when sent. */
      source?: string | null,
    ) =>
      [
        ...queryKeys.appointments.all(),
        'availability',
        keyScope(accessToken),
        date ?? null,
        serviceId ?? null,
        practitionerId ?? null,
        ownerVenueId ?? null,
        variantId ?? null,
        addonsKey ?? null,
        durationMinutes ?? null,
        excludeBookingId ?? null,
        ...(source ? [source] : []),
      ] as const,
    monthAvailability: (
      accessToken?: string | null,
      serviceId?: string | null,
      practitionerId?: string | null,
      year?: number,
      month?: number,
      variantId?: string | null,
      addonsKey?: string | null,
      durationMinutes?: number | null,
    ) =>
      [
        ...queryKeys.appointments.all(),
        'monthAvailability',
        keyScope(accessToken),
        serviceId ?? null,
        practitionerId ?? null,
        year ?? null,
        month ?? null,
        variantId ?? null,
        addonsKey ?? null,
        durationMinutes ?? null,
      ] as const,
  },

  linkedVenues: {
    all: () => [...queryKeys.all, 'linkedVenues'] as const,
    list: (accessToken?: string | null) =>
      [...queryKeys.linkedVenues.all(), 'list', keyScope(accessToken)] as const,
    detail: (accessToken?: string | null, linkId?: string | null) =>
      [...queryKeys.linkedVenues.all(), 'detail', keyScope(accessToken), linkId ?? null] as const,
    incoming: (accessToken?: string | null) =>
      [...queryKeys.linkedVenues.all(), 'incoming', keyScope(accessToken)] as const,
    search: (accessToken?: string | null, q?: string | null) =>
      [...queryKeys.linkedVenues.all(), 'search', keyScope(accessToken), q ?? null] as const,
    lookup: (accessToken?: string | null, slug?: string | null, collective?: boolean) =>
      [...queryKeys.linkedVenues.all(), 'lookup', keyScope(accessToken), slug ?? null, Boolean(collective)] as const,
    invite: (accessToken?: string | null, token?: string | null) =>
      [...queryKeys.linkedVenues.all(), 'invite', keyScope(accessToken), token ?? null] as const,
    // Invitations to businesses that are not on ResNeo yet (CO-2).
    invitations: (accessToken?: string | null) =>
      [...queryKeys.linkedVenues.all(), 'invitations', keyScope(accessToken)] as const,
    openInvitation: (accessToken?: string | null, token?: string | null) =>
      [...queryKeys.linkedVenues.all(), 'openInvitation', keyScope(accessToken), token ?? null] as const,
    myCalendars: (accessToken?: string | null) =>
      [...queryKeys.linkedVenues.all(), 'myCalendars', keyScope(accessToken)] as const,
    notificationPrefs: (accessToken?: string | null) =>
      [...queryKeys.linkedVenues.all(), 'notificationPrefs', keyScope(accessToken)] as const,
    audit: (accessToken?: string | null, linkId?: string | null, filtersKey?: string | null) =>
      [
        ...queryKeys.linkedVenues.all(),
        'audit',
        keyScope(accessToken),
        linkId ?? null,
        filtersKey ?? null,
      ] as const,
  },

  linkedCalendar: {
    all: () => [...queryKeys.all, 'linkedCalendar'] as const,
    range: (accessToken?: string | null, from?: string | null, to?: string | null) =>
      [...queryKeys.linkedCalendar.all(), keyScope(accessToken), from ?? null, to ?? null] as const,
    guests: (accessToken?: string | null, venueId?: string | null, q?: string | null) =>
      [
        ...queryKeys.linkedCalendar.all(),
        'guests',
        keyScope(accessToken),
        venueId ?? null,
        q ?? null,
      ] as const,
    venueProfile: (accessToken?: string | null, venueId?: string | null) =>
      [...queryKeys.linkedCalendar.all(), 'venueProfile', keyScope(accessToken), venueId ?? null] as const,
  },

  /** GET /api/venue/staff-collective: the live collective the venue books for (web 2026-09-04). */
  staffCollective: {
    all: () => [...queryKeys.all, 'staffCollective'] as const,
    current: (accessToken?: string | null) =>
      [...queryKeys.staffCollective.all(), keyScope(accessToken)] as const,
  },

  collectives: {
    all: () => [...queryKeys.all, 'collectives'] as const,
    list: (accessToken?: string | null) =>
      [...queryKeys.collectives.all(), 'list', keyScope(accessToken)] as const,
    detail: (accessToken?: string | null, collectiveId?: string | null) =>
      [...queryKeys.collectives.all(), 'detail', keyScope(accessToken), collectiveId ?? null] as const,
    catalogue: (accessToken?: string | null, collectiveId?: string | null) =>
      [...queryKeys.collectives.all(), 'catalogue', keyScope(accessToken), collectiveId ?? null] as const,
    slug: (accessToken?: string | null, slug?: string | null) =>
      [...queryKeys.collectives.all(), 'slug', keyScope(accessToken), slug ?? null] as const,
    joinPreview: (accessToken?: string | null, collectiveId?: string | null) =>
      [...queryKeys.collectives.all(), 'joinPreview', keyScope(accessToken), collectiveId ?? null] as const,
    sameNames: (accessToken?: string | null, collectiveId?: string | null) =>
      [...queryKeys.collectives.all(), 'sameNames', keyScope(accessToken), collectiveId ?? null] as const,
    adoptions: (accessToken?: string | null, collectiveId?: string | null) =>
      [...queryKeys.collectives.all(), 'adoptions', keyScope(accessToken), collectiveId ?? null] as const,
    adoptionReview: (accessToken?: string | null, collectiveId?: string | null, itemId?: string | null) =>
      [...queryKeys.collectives.all(), 'adoptionReview', keyScope(accessToken), collectiveId ?? null, itemId ?? null] as const,
    // The links a venue joining needs (web 2026-10-28).
    candidates: (accessToken?: string | null) =>
      [...queryKeys.collectives.all(), 'candidates', keyScope(accessToken)] as const,
    inviteCheck: (accessToken?: string | null, collectiveId?: string | null, venueId?: string | null) =>
      [...queryKeys.collectives.all(), 'inviteCheck', keyScope(accessToken), collectiveId ?? null, venueId ?? null] as const,
    linkTodos: (accessToken?: string | null) =>
      [...queryKeys.collectives.all(), 'linkTodos', keyScope(accessToken)] as const,
  },

  // Collective client sharing (web Docs/collective-client-sharing-plan.md §8).
  clientSharing: {
    all: () => [...queryKeys.all, 'clientSharing'] as const,
    status: (accessToken?: string | null, collectiveId?: string | null) =>
      [...queryKeys.clientSharing.all(), 'status', keyScope(accessToken), collectiveId ?? null] as const,
    summary: (accessToken?: string | null) =>
      [...queryKeys.clientSharing.all(), 'summary', keyScope(accessToken)] as const,
    check: (accessToken?: string | null, collectiveId?: string | null, offset = 0) =>
      [...queryKeys.clientSharing.all(), 'check', keyScope(accessToken), collectiveId ?? null, offset] as const,
    guest: (accessToken?: string | null, guestId?: string | null) =>
      [...queryKeys.clientSharing.all(), 'guest', keyScope(accessToken), guestId ?? null] as const,
  },
} as const;
