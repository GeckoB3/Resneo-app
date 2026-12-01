import { scrubBreadcrumb, scrubEvent, scrubUrl } from './scrub-url';

describe('scrubUrl (PUB-8)', () => {
  it('filters credential query and fragment values', () => {
    expect(scrubUrl('https://www.resneo.com/api/venue/account-links/invite?token=abc&x=1')).toBe(
      'https://www.resneo.com/api/venue/account-links/invite?token=[Filtered]&x=1',
    );
    expect(scrubUrl('resneo://callback#access_token=a&refresh_token=b&type=magiclink')).toBe(
      'resneo://callback#access_token=[Filtered]&refresh_token=[Filtered]&type=magiclink',
    );
  });

  it('filters credential path segments and leaves ordinary URLs alone', () => {
    expect(scrubUrl('https://www.resneo.com/manage/b1/tok')).toBe('https://www.resneo.com/manage/b1/[Filtered]');
    expect(scrubUrl('https://www.resneo.com/api/venue/bookings?date=2026-12-01')).toBe(
      'https://www.resneo.com/api/venue/bookings?date=2026-12-01',
    );
  });

  it('scrubs breadcrumbs and events', () => {
    expect(scrubBreadcrumb({ category: 'fetch', data: { url: '/x?hmac=1' } }).data?.url).toBe('/x?hmac=[Filtered]');
    const event = scrubEvent({ request: { url: '/c/abc' }, breadcrumbs: [{ data: { to: '/v/tok' } }] });
    expect(event.request?.url).toBe('/c/[Filtered]');
    expect(event.breadcrumbs?.[0]?.data?.to).toBe('/v/[Filtered]');
  });
});
