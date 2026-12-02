import { WEB_ORIGIN_FALLBACK, webOrigin } from '@/lib/web/web-origin';

const mockGetWebUrl = jest.fn<string, []>();
jest.mock('@/lib/env', () => ({ getWebUrl: () => mockGetWebUrl() }));

describe('webOrigin (AP-4)', () => {
  it('uses the configured web address when there is one', () => {
    mockGetWebUrl.mockReturnValue('https://staging.example.com');
    expect(webOrigin()).toBe('https://staging.example.com');
  });

  it('falls back to the ResNeo address, never the old project name', () => {
    mockGetWebUrl.mockReturnValue('');
    expect(webOrigin()).toBe('https://www.resneo.com');
    expect(WEB_ORIGIN_FALLBACK).not.toContain('reserve-ni');
  });
});
