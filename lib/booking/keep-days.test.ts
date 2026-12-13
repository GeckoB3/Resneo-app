/** The month check for a visit with more than one person (web PB-7, 13 Dec 2026). */
import { keepDays, visitDayChain } from '@/lib/booking/keep-days';

describe('keepDays', () => {
  it('keeps the days the check says yes to, in date order', async () => {
    const kept = await keepDays(['2026-12-22', '2026-12-21', '2026-12-28'], async (d) => d !== '2026-12-22');
    expect(kept).toEqual(['2026-12-21', '2026-12-28']);
  });

  it('asks a few days at a time', async () => {
    let inFlight = 0;
    let most = 0;
    const days = Array.from({ length: 10 }, (_, i) => `2026-12-${String(i + 10)}`);
    await keepDays(
      days,
      async () => {
        inFlight += 1;
        most = Math.max(most, inFlight);
        await Promise.resolve();
        inFlight -= 1;
        return true;
      },
      4,
    );
    expect(most).toBe(4);
  });
});

describe('visitDayChain', () => {
  const chain = [{ service_id: 'a' }, { service_id: 'b' }];

  it('is the chain for a visit with two people', () => {
    expect(visitDayChain(chain, true, ['rachel', 'david'])).toBe(chain);
  });

  it('is null for one person throughout, an unchosen person, or no person per service', () => {
    expect(visitDayChain(chain, true, ['rachel', 'rachel'])).toBeNull();
    expect(visitDayChain(chain, true, ['rachel', null])).toBeNull();
    expect(visitDayChain(chain, false, ['rachel', 'david'])).toBeNull();
    expect(visitDayChain(null, true, ['rachel', 'david'])).toBeNull();
    expect(visitDayChain([chain[0]!], true, ['rachel'])).toBeNull();
  });
});
