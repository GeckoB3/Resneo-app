import { planStatusLabel, planStatusWarning } from '@/lib/billing/plan-status';

describe('planStatusWarning (AP-3)', () => {
  it('says what happened in plain words, never the raw status', () => {
    expect(planStatusWarning('past_due')).toBe("Your last payment didn't go through. Tap to update your card.");
    expect(planStatusWarning('cancelling')).toBe('Your plan is set to end. Tap to keep it running.');
    expect(planStatusWarning('cancelled')).toBe('Your plan has ended. Tap to start it again.');
    for (const status of ['active', 'trialing', 'past_due', 'cancelling', 'cancelled', 'incomplete', null] as const) {
      const text = planStatusWarning(status);
      expect(text).not.toMatch(/past_due|_/);
      expect(text).not.toContain('—');
    }
  });
});

describe('planStatusLabel', () => {
  it('keeps the Plan screen badges', () => {
    expect(planStatusLabel('past_due')).toEqual({ label: 'Payment due', tone: 'danger' });
    expect(planStatusLabel('trialing')).toEqual({ label: 'Trial', tone: 'brand' });
    expect(planStatusLabel(null)).toEqual({ label: 'Unknown', tone: 'neutral' });
  });
});
