import { buildDestinations } from '@/lib/navigation/more-destinations';
import { searchDestinations } from '@/lib/navigation/search-destinations';
import type { BookingModel } from '@/types/venue';

const admin = buildDestinations({
  isAdmin: true,
  enabledModels: new Set<BookingModel>(['unified_scheduling']),
  pricingTier: 'appointments',
  complianceEnabled: true,
  waitlistEnabled: true,
});
const first = (term: string) => searchDestinations(admin, term)[0]?.id;
const all = (term: string) => searchDestinations(admin, term).map((d) => d.id);

describe('searchDestinations (AS-10, AD-15)', () => {
  it.each([
    ['holiday', 'availability'],
    ['Holidays', 'availability'],
    ['day off', 'availability'],
    ['add a day off', 'availability'],
    ['bank holiday', 'hours'],
    ['deposit', 'services'],
    ['no-show fee', 'services'],
    ['no show fee', 'services'],
    ['cancellation notice', 'services'],
    ['reminder', 'communications'],
    ['SMS', 'communications'],
    ['password', 'account'],
  ])('%s opens %s first', (term, id) => {
    expect(first(term)).toBe(id);
  });

  it('puts a screen named for the word before one that only mentions it', () => {
    expect(first('compliance')).toBe('compliance');
    expect(first('report')).toBe('reports');
  });

  it('needs every word, at the start of a word', () => {
    expect(all('deposit holiday')).toEqual([]);
    // "age" is inside "manage", which is not what was meant.
    expect(all('age')).toEqual([]);
  });

  it('finds nothing for nothing typed', () => {
    expect(all('  ')).toEqual([]);
  });

  it('only offers what this person can reach', () => {
    const staff = buildDestinations({
      isAdmin: false,
      enabledModels: new Set<BookingModel>(['unified_scheduling']),
      pricingTier: 'appointments',
      complianceEnabled: false,
      waitlistEnabled: false,
    });
    expect(searchDestinations(staff, 'reminder').map((d) => d.id)).not.toContain('communications');
  });
});
