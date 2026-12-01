import { DEFAULT_COMPLIANCE_CONFIG, parseComplianceConfig } from '@/lib/compliance/config';

describe('compliance config', () => {
  it('no longer carries the retired default_capture_method and incomplete_behaviour (WEAK-16, WEAK-17)', () => {
    expect(DEFAULT_COMPLIANCE_CONFIG).not.toHaveProperty('default_capture_method');
    expect(DEFAULT_COMPLIANCE_CONFIG).not.toHaveProperty('incomplete_behaviour');

    const parsed = parseComplianceConfig({
      compliance: { reminder_cadence_days: 7, default_capture_method: 'both', incomplete_behaviour: 'warn_only' },
    });
    expect(parsed).not.toHaveProperty('default_capture_method');
    expect(parsed).not.toHaveProperty('incomplete_behaviour');
    expect(parsed.reminder_cadence_days).toBe(7);
  });
});
