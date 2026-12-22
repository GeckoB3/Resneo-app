import { bookedServiceName, serviceWithOption } from '@/lib/booking/service-with-option';

describe('serviceWithOption (LV-3)', () => {
  it('names the service and the option chosen', () => {
    expect(serviceWithOption('Haircut', 'Short Hair')).toBe('Haircut – Short Hair');
  });

  it('is the service alone when there is no option', () => {
    expect(serviceWithOption('Haircut', null)).toBe('Haircut');
    expect(serviceWithOption('Haircut', '  ')).toBe('Haircut');
  });

  it('does not say the option twice when the name already holds it', () => {
    expect(serviceWithOption('Haircut – Short Hair', 'short hair')).toBe('Haircut – Short Hair');
  });

  it('falls back to the option, then to nothing', () => {
    expect(serviceWithOption(null, 'Short Hair')).toBe('Short Hair');
    expect(serviceWithOption(' ', null)).toBeNull();
  });
});

describe('bookedServiceName', () => {
  it('prefers the name the booking was made under', () => {
    expect(
      bookedServiceName({
        service_name_snapshot: 'Haircut',
        booking_item_name: 'Cut and finish',
        service_variant_name: 'Short Hair',
      }),
    ).toBe('Haircut – Short Hair');
    expect(bookedServiceName({ booking_item_name: 'Haircut' })).toBe('Haircut');
  });
});
