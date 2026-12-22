import { bannerItemsFromFeed, filterVisibleBannerItems } from '@/lib/linked/banner-items';

describe('bannerItemsFromFeed (web plan §4)', () => {
  it('turns each feed array into a row with its own destination', () => {
    const items = bannerItemsFromFeed({
      incomingRequests: [
        { id: 'l1', otherVenueName: 'Sept 22 Hair', createdAt: '2026-09-19T10:00:00Z', collective: { id: 'c1', name: 'Sept Collective' } },
        { id: 'l2', otherVenueName: 'Plain Business', createdAt: '2026-09-19T10:00:00Z', collective: null },
      ],
      outgoingRequests: [{ id: 'l3', otherVenueName: 'Waiting Business', createdAt: '2026-09-19T10:00:00Z', collective: null }],
      pendingChanges: [{ id: 'l4', otherVenueName: 'Change Business' }],
      collectiveSetup: [{ collectiveId: 'c2', name: 'Two Salons', slug: 'two-salons', memberNames: ['A', 'B'], reason: 'no_services' }],
      memberWaiting: [{ collectiveId: 'c3', name: 'Host Collective', hostName: 'The Host' }],
    });
    expect(items.map((i) => [i.id, i.href])).toEqual([
      ['request:l1', '/linked-venues?review=l1'],
      ['request:l2', '/linked-venues?review=l2'],
      ['waiting:l3', '/linked-venues'],
      ['change:l4', '/linked-venues/l4'],
      ['setup:c2', '/collectives?setup=c2'],
      ['member-waiting:c3', '/collectives'],
    ]);
    expect(items[0]!.text).toBe('Sept 22 Hair wants to link with your business and start Sept Collective, a shared booking page.');
    expect(items[1]!.text).toBe('Plain Business wants to link with your business.');
    expect(items[4]!.text).toBe('A and B joined Two Salons. Two short steps make your shared booking page live.');
    expect(items[4]!.cta).toBe('Continue setup');
    expect(items[5]!.text).toContain('The Host is setting up the shared booking page');
  });

  it('says "join" rather than "start" for a collective that is already running (web 2026-10-28)', () => {
    const items = bannerItemsFromFeed({
      incomingRequests: [
        { id: 'l1', otherVenueName: 'Bright Cuts', createdAt: '', collective: { id: 'c1', name: 'Northside', live: true } },
      ],
      outgoingRequests: [
        { id: 'l2', otherVenueName: 'Zen Studio', createdAt: '', collective: { id: 'c1', name: 'Northside', live: true } },
        { id: 'l3', otherVenueName: 'New Salon', createdAt: '', collective: { id: 'c2', name: 'Two Salons' } },
      ],
      pendingChanges: [],
    });
    expect(items.map((i) => i.text)).toEqual([
      'Bright Cuts invited you to join Northside. Accepting links you with every business in it and joins, in one step.',
      'Waiting for Zen Studio to review your link request and join Northside.',
      'Waiting for New Salon to review your link request and join Two Salons. Once they accept, Continue setup appears here.',
    ]);
  });

  it('shows an invitation no link request carries, opening its join sheet (web 2026-10-28)', () => {
    const items = bannerItemsFromFeed({
      incomingRequests: [],
      pendingChanges: [],
      incomingInvitations: [{ collectiveId: 'c 1', name: 'Northside', hostName: 'Bright Cuts' }],
    });
    expect(items).toEqual([
      {
        id: 'invitation:c 1',
        kind: 'invitation',
        text: 'Bright Cuts invited you to join Northside. Accepting links you with every business in it at full access, and joins, in one step.',
        cta: 'Review invitation',
        href: '/collectives?join=c%201',
      },
    ]);
  });

  it('puts the invitation this login signed up with first, and opens it (CO-2)', () => {
    const feed = { incomingRequests: [{ id: 'l1', otherVenueName: 'V', createdAt: '' }], pendingChanges: [] };
    const [first, second] = bannerItemsFromFeed({
      ...feed,
      savedInvitation: { token: 'tok 1', host_name: 'Aura', collective_name: 'The Old Bank' },
    });
    expect(first).toEqual({
      id: 'saved-invitation:tok 1',
      kind: 'saved-invitation',
      text: 'Aura has invited you to join The Old Bank.',
      cta: 'Open invitation',
      href: '/linked-venues?invitation=tok%201',
    });
    expect(second?.kind).toBe('request');
    expect(
      bannerItemsFromFeed({ ...feed, savedInvitation: { token: 't', host_name: 'Aura', collective_name: null } })[0]?.text,
    ).toBe('Aura has invited you to link your businesses.');
    expect(bannerItemsFromFeed({ ...feed, savedInvitation: null }).map((i) => i.kind)).toEqual(['request']);
  });

  it('copes with an older server that sends only the first two arrays', () => {
    expect(bannerItemsFromFeed({ incomingRequests: [], pendingChanges: [] })).toEqual([]);
    expect(bannerItemsFromFeed(undefined)).toEqual([]);
  });

  it('hides a row dismissed within the last 24 hours and shows it again after', () => {
    const items = bannerItemsFromFeed({ incomingRequests: [{ id: 'l1', otherVenueName: 'V', createdAt: '' }], pendingChanges: [] });
    const now = 1_000_000_000_000;
    expect(filterVisibleBannerItems(items, { 'request:l1': now - 60_000 }, now)).toEqual([]);
    expect(filterVisibleBannerItems(items, { 'request:l1': now - 25 * 60 * 60 * 1000 }, now)).toHaveLength(1);
  });
});
