import { WHAT_NEXT_STEPS, whatNextSteps } from '@/lib/import/what-next-copy';

describe('whatNextSteps', () => {
  it('is the usual steps for a business with its own booking page', () => {
    expect(whatNextSteps(null)).toBe(WHAT_NEXT_STEPS);
  });

  it('sends a collective member to check the shared page instead of setting up its own', () => {
    const steps = whatNextSteps({ name: 'Juniper Hair Studio' });
    const page = steps.find((s) => s.appTarget === 'booking_page')!;
    expect(page.link).toBe('Check how you appear on the Juniper Hair Studio booking page');
    expect(page.rest).toBe(', where your clients book with you now, and share its link.');
    expect(steps.map((s) => s.link ?? '').join(' ')).not.toContain('Set up your ResNeo booking page');
    expect(steps).toHaveLength(WHAT_NEXT_STEPS.length);
    expect(JSON.stringify(steps)).not.toContain('—');
  });

  it('asks a member to suggest what it imported, since the host adds services to the page (CO-5)', () => {
    const steps = whatNextSteps({ name: 'Juniper Hair Studio', host_name: 'Willow Rooms' });
    const at = steps.findIndex((s) => s.appTarget === 'collective');
    expect(steps[at - 1]?.appTarget).toBe('services');
    expect(steps[at]).toMatchObject({
      link: 'Suggest your new services to Willow Rooms',
      rest: ', so clients can book them on the Juniper Hair Studio page.',
      webHref: '/dashboard/collective',
    });
    expect(whatNextSteps(null).some((s) => s.appTarget === 'collective')).toBe(false);
  });
});
