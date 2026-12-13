import { isLoneSameNameGroup } from '@/lib/booking/addon-group-heading';

describe('isLoneSameNameGroup', () => {
  it('is a group with one extra of the same name', () => {
    expect(isLoneSameNameGroup('Olaplex Treatment', [{ name: 'olaplex treatment ' }])).toBe(true);
  });

  it('is not a named group of several extras, or one extra under another name', () => {
    expect(isLoneSameNameGroup('Toner', [{ name: 'Toner' }, { name: 'Gloss' }])).toBe(false);
    expect(isLoneSameNameGroup('Finishing', [{ name: 'Hot Towel Finish' }])).toBe(false);
  });
});
