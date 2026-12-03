import { supportSentFrom, supportSentLines, SUPPORT_CATEGORY_OPTIONS } from '@/lib/support/support-copy';

describe('Support, as the web (HF-7; phone test, 3 Dec 2026)', () => {
  it('offers the urgent category the web has', () => {
    expect(SUPPORT_CATEGORY_OPTIONS.map((o) => o.value)).toEqual(['general', 'billing', 'technical', 'feature_request', 'urgent']);
  });

  it('shows the reference, says it was emailed, and notes an urgent message', () => {
    const sent = supportSentFrom({ ok: true, reference: 'RN-AB34-CD', acknowledged: true }, 'urgent');
    expect(supportSentLines(sent)).toEqual({
      reference: 'Your reference is RN-AB34-CD.',
      body: 'We have emailed this reference to you too. We usually reply within 24 hours.',
      urgent: 'You marked this as urgent, so it reaches our team flagged as urgent.',
    });
  });

  it('says only the reply promise when an older web sends no reference', () => {
    expect(supportSentLines(supportSentFrom({ ok: true }, 'general'))).toEqual({
      reference: null,
      body: 'We usually reply within 24 hours.',
      urgent: null,
    });
    expect(supportSentLines(supportSentFrom(null, 'billing')).reference).toBeNull();
  });
});
