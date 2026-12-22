import { newClientFromSearch } from '@/lib/booking/new-client-from-search';

describe('newClientFromSearch', () => {
  it('splits a name into first name and surname, tidying one typed in small letters', () => {
    expect(newClientFromSearch(' sarah   jones ', 'GB')).toEqual({
      label: 'Add “Sarah Jones” as a new client',
      fields: { first_name: 'Sarah', last_name: 'Jones' },
    });
    expect(newClientFromSearch("mary o'neill-smith", 'GB')?.fields).toEqual({
      first_name: 'Mary',
      last_name: "O'Neill-Smith",
    });
  });

  it('keeps a name typed with capitals as it was typed', () => {
    expect(newClientFromSearch('Anna van der Berg', 'GB')?.fields).toEqual({
      first_name: 'Anna',
      last_name: 'van der Berg',
    });
  });

  it('puts a number in the phone, in the business country, and never in the name', () => {
    expect(newClientFromSearch('07725 123456', 'GB')?.fields).toEqual({ phone: '+447725123456' });
    expect(newClientFromSearch('+353 87 123 4567', 'GB')?.fields).toEqual({ phone: '+353871234567' });
    // Part of a number is carried as typed, for staff to finish.
    expect(newClientFromSearch('077251', 'GB')?.fields.phone).toContain('77251');
  });

  it('puts an email in the email', () => {
    expect(newClientFromSearch('jo@example.com', 'GB')?.fields).toEqual({ email: 'jo@example.com' });
  });

  it('offers nothing for an empty search', () => {
    expect(newClientFromSearch('  ', 'GB')).toBeNull();
  });
});
