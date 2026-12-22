import {
  collectiveBadge,
  collectiveServiceLines,
  collectiveStatusBadge,
  isHeldBack,
  isManagedByHost,
  isParked,
  suggestActionFor,
  venueCollectiveOf,
} from '@/lib/services/collective-service';
import type { ServiceCollectiveBlock } from '@/types/services-manage';

const block = (over: Partial<ServiceCollectiveBlock> = {}): ServiceCollectiveBlock => ({
  role: 'replica',
  collective_id: 'col-1',
  collective_name: 'Northside',
  host_venue_name: 'Bright Cuts',
  item_id: 'item-1',
  locked_fields: [],
  delegated_fields: [],
  status: 'up_to_date',
  status_reason: null,
  last_applied_at: null,
  hidden_reasons: [],
  ...over,
});

describe('collective services', () => {
  it('says nothing outside a collective', () => {
    expect(collectiveBadge({})).toBeNull();
    expect(collectiveStatusBadge({ collective: null })).toBeNull();
    expect(collectiveServiceLines({})).toEqual([]);
    expect(isManagedByHost({})).toBe(false);
  });

  it('marks a member copy as the host’s, with only the calendar choice left to the business', () => {
    const service = { collective: block() };
    expect(isManagedByHost(service)).toBe(true);
    expect(collectiveBadge(service)).toEqual({ label: 'From Bright Cuts', tone: 'brand' });
    expect(collectiveStatusBadge(service)).toBeNull();
    expect(collectiveServiceLines(service)[0]).toBe(
      'Bright Cuts manages this service for Northside. You choose which of your calendars offer it. For anything else, ask Bright Cuts.',
    );
  });

  it('treats a retired copy as the host’s too, and a parked service as the business’s own', () => {
    expect(isManagedByHost({ collective: block({ role: 'retired' }) })).toBe(true);
    const parked = { collective: block({ role: 'parked', status: 'hidden' }) };
    expect(isManagedByHost(parked)).toBe(false);
    expect(isParked(parked)).toBe(true);
    expect(collectiveBadge(parked)).toEqual({ label: 'Parked', tone: 'warning' });
    expect(collectiveStatusBadge(parked)).toBeNull();
    expect(collectiveServiceLines(parked)[0]).toMatch(/^Parked while your business is part of Northside/);
  });

  it('names the one business where clients cannot book, and explains why', () => {
    const reason = 'Clients cannot book this at Light 3, because card payments are not set up there.';
    const service = {
      collective: block({
        role: 'master',
        status: 'hidden',
        status_reason: reason,
        hidden_reasons: [{ venue_id: 'v3', venue_name: 'Light 3', reason: 'payments' }],
      }),
    };
    expect(collectiveBadge(service)).toEqual({ label: 'Collective', tone: 'brand' });
    expect(collectiveStatusBadge(service)).toEqual({ label: 'Hidden at Light 3', tone: 'warning' });
    expect(collectiveServiceLines(service)).toEqual([
      'This service is on the Northside page. Saving it updates it at every business.',
      reason,
    ]);
  });

  it('keeps the pill plain when the reason is not one business', () => {
    const staffOnly = {
      collective: block({ status: 'hidden', hidden_reasons: [{ venue_id: 'v3', venue_name: 'Light 3', reason: 'staff_only' }] }),
    };
    expect(collectiveStatusBadge(staffOnly)?.label).toBe('Hidden');
    expect(collectiveStatusBadge({ collective: block({ status: 'failed' }) })).toEqual({ label: 'Could not update', tone: 'danger' });
  });

  // CQ-13 (regression): a switched-off page service used to read as any other, with its copies' state.
  it("says a switched-off page service cannot be booked anywhere, naming every business, in place of how its copies are", () => {
    const master = {
      is_active: false,
      collective: block({ role: 'master', status: 'updating', status_reason: 'Updating at Light 3.' }),
    };
    expect(collectiveStatusBadge(master)).toBeNull();
    expect(collectiveServiceLines(master, { memberVenueNames: ['Light 3', 'Aura Hair Studio'] })).toEqual([
      'This service is on the Northside page. Saving it updates it at every business.',
      'Switched off, so nobody can book it on the Northside page or at Light 3 and Aura Hair Studio.',
    ]);
    // Without the names (a member, or an older server), the line still reads.
    expect(collectiveServiceLines(master)[1]).toBe(
      'Switched off, so nobody can book it on the Northside page or at the other businesses.',
    );
  });

  it("says a member's copy the host switched off cannot be booked (R3-20)", () => {
    const replica = { is_active: false, collective: block({ role: 'replica' }) };
    expect(collectiveStatusBadge(replica)).toBeNull();
    expect(collectiveServiceLines(replica)).toEqual([
      'Bright Cuts manages this service for Northside. You choose which of your calendars offer it. For anything else, ask Bright Cuts.',
      'Switched off by Bright Cuts, so nobody can book it',
    ]);
    // A parked service switched off is the venue's own business: no such line.
    expect(collectiveServiceLines({ is_active: false, collective: block({ role: 'parked' }) })).toHaveLength(1);
  });

  it('never writes an em-dash', () => {
    for (const role of ['master', 'replica', 'retired', 'parked'] as const) {
      for (const line of collectiveServiceLines({ collective: block({ role }) })) {
        expect(line).not.toContain('—');
      }
    }
  });
});

describe('a service off the page before the page takes bookings (CO-1)', () => {
  const open = { id: 'svc-3', collective: block({ role: 'parked', venue_role: 'member', held_back: false }) };

  it('is not called parked, and says it still takes bookings', () => {
    expect(isHeldBack(open)).toBe(false);
    expect(collectiveBadge(open)).toEqual({ label: 'Not on the page', tone: 'neutral' });
    expect(collectiveServiceLines(open)[0]).toMatch(/takes bookings as usual/);
    expect(venueCollectiveOf([open])?.heldBack).toBe(false);
  });

  it('can still be suggested to the host', () => {
    expect(suggestActionFor(open, { isAdmin: true, collective: venueCollectiveOf([open]), suggestedIds: new Set() })?.canSuggest).toBe(true);
  });

  it('is held back on a server that does not say', () => {
    expect(isHeldBack({ collective: block({ role: 'parked' }) })).toBe(true);
    expect(isHeldBack({ collective: block({ role: 'master' }) })).toBe(false);
  });
});

describe('venueCollectiveOf', () => {
  it('is null outside a collective', () => {
    expect(venueCollectiveOf([{}, { collective: null }])).toBeNull();
  });

  it("reads the side from the block's own venue_role, never from the roles", () => {
    // A member whose services are all parked would read as the host if guessed from the roles.
    const member = venueCollectiveOf([{ collective: block({ role: 'parked', venue_role: 'member' }) }]);
    expect(member).toEqual({ id: 'col-1', name: 'Northside', hostVenueName: 'Bright Cuts', isHost: false, heldBack: true });
    expect(venueCollectiveOf([{ collective: block({ role: 'replica', venue_role: 'host' }) }])?.isHost).toBe(true);
  });

  it('falls back to the roles for an older server', () => {
    expect(venueCollectiveOf([{ collective: block({ role: 'master' }) }])?.isHost).toBe(true);
    expect(venueCollectiveOf([{ collective: block({ role: 'replica' }) }])?.isHost).toBe(false);
  });
});

describe('suggestActionFor (web "Suggest to {host}")', () => {
  const member = { id: 'col-1', name: 'Northside', hostVenueName: 'Host Business', isHost: false, heldBack: true };
  const parked = { id: 'svc-3', collective: block({ role: 'parked' }) };
  const none = new Set<string>();

  it("offers a member admin's parked service to the host", () => {
    expect(suggestActionFor(parked, { isAdmin: true, collective: member, suggestedIds: none })).toEqual({
      label: 'Suggest to Host Business',
      canSuggest: true,
    });
  });

  it('says it was suggested while the host has not answered, instead of offering it again', () => {
    expect(suggestActionFor(parked, { isAdmin: true, collective: member, suggestedIds: new Set(['svc-3']) })).toEqual({
      label: 'Suggested to Host Business',
      canSuggest: false,
    });
  });

  it('offers nothing to the host, to staff, or for a service already on the page', () => {
    expect(suggestActionFor(parked, { isAdmin: true, collective: { ...member, isHost: true }, suggestedIds: none })).toBeNull();
    expect(suggestActionFor(parked, { isAdmin: false, collective: member, suggestedIds: none })).toBeNull();
    expect(
      suggestActionFor({ id: 'svc-4', collective: block({ role: 'replica' }) }, { isAdmin: true, collective: member, suggestedIds: none }),
    ).toBeNull();
    expect(suggestActionFor(parked, { isAdmin: true, collective: null, suggestedIds: none })).toBeNull();
  });
});
