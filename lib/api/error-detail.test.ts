/**
 * Surfacing the WHICH of a rejected schema parse.
 *
 * The API answers a failed zod parse with a bare `{ error: 'Invalid request',
 * details: error.flatten() }`. The app showed only `error`, so a service whose
 * price was blank failed every save with "Invalid request" whatever had been
 * edited — the field at fault was on the wire the whole time and simply never
 * read. These pin that it now reaches the user, and that nothing else regresses
 * into a worse message.
 */
import { getApiErrorMessage, zodDetailMessage } from '@/lib/api/client';
import { FRIENDLY_REQUEST_FAILED, FRIENDLY_SERVER_ERROR } from '@/lib/api/friendly-errors';

describe('zodDetailMessage', () => {
  it('names the first offending field, in readable words', () => {
    expect(
      zodDetailMessage({
        formErrors: [],
        fieldErrors: { price_pence: ['Expected number, received null'] },
      }),
    ).toBe('price pence: Expected number, received null');
  });

  it('falls back to a form-level error when no field is named', () => {
    expect(
      zodDetailMessage({ formErrors: ['Set a price when charging full payment'], fieldErrors: {} }),
    ).toBe('Set a price when charging full payment');
  });

  it('returns null when there is nothing usable to say', () => {
    expect(zodDetailMessage(undefined)).toBeNull();
    expect(zodDetailMessage(null)).toBeNull();
    expect(zodDetailMessage('nope')).toBeNull();
    expect(zodDetailMessage({ formErrors: [], fieldErrors: {} })).toBeNull();
    // A field key present but carrying no message must not produce "price pence: undefined".
    expect(zodDetailMessage({ fieldErrors: { price_pence: [] } })).toBeNull();
    expect(zodDetailMessage({ fieldErrors: { price_pence: ['   '] } })).toBeNull();
  });
});

describe('getApiErrorMessage', () => {
  it('appends the field detail to a 400', () => {
    expect(
      getApiErrorMessage(
        {
          error: 'Invalid request',
          details: { fieldErrors: { duration_minutes: ['Number must be less than or equal to 480'] } },
        },
        400,
      ),
    ).toBe('Invalid request (duration minutes: Number must be less than or equal to 480)');
  });

  it('reads the device registration 400 in the house shape (2026-10-09), which keeps details', () => {
    expect(
      getApiErrorMessage(
        {
          error: 'Some device details need checking.',
          code: 'VALIDATION_FAILED',
          fields: [{ path: 'platform', message: 'Invalid enum value' }],
          details: { formErrors: [], fieldErrors: { platform: ['Invalid enum value'] } },
        },
        400,
      ),
    ).toBe('Some device details need checking. (platform: Invalid enum value)');
  });

  it('explains a suspended account (web Compliance tab), whatever the server words', () => {
    expect(getApiErrorMessage({ error: 'Anything', code: 'VENUE_SUSPENDED' }, 403)).toBe(
      'This account has been suspended by ResNeo. Contact support@resneo.com if you think this is a mistake.',
    );
  });

  it('leaves a 400 without details exactly as the server phrased it', () => {
    expect(getApiErrorMessage({ error: 'Missing id' }, 400)).toBe('Missing id');
  });

  it('does not touch other statuses', () => {
    // A 409's own message is already specific; appending zod noise would bury it.
    expect(getApiErrorMessage({ error: 'This payment cannot be refunded' }, 409)).toBe(
      'This payment cannot be refunded',
    );
    expect(getApiErrorMessage({ error: 'Only venue admins can do that' }, 403)).toBe(
      'Only venue admins can do that',
    );
  });

  it('shows the venue settings lock refusal as the server words it (web ACC-F7 / X-F10)', () => {
    const ended =
      'Your plan has ended, so you can update your name, contact details and address, but not how you take bookings, until you resubscribe.';
    expect(
      getApiErrorMessage(
        { error: ended, code: 'VENUE_SUBSCRIPTION_EXPIRED', locked_fields: ['slug'] },
        403,
      ),
    ).toBe(ended);
    const pastDue =
      'Your last payment did not go through, so you can update your name, contact details and address, but not how you take bookings, until the payment method is updated under Settings, then Plan.';
    expect(
      getApiErrorMessage({ error: pastDue, code: 'VENUE_PAST_DUE', locked_fields: ['timezone'] }, 403),
    ).toBe(pastDue);
    // Any other locked write keeps the app's own line.
    expect(
      getApiErrorMessage({ error: 'Your subscription has ended.', code: 'VENUE_SUBSCRIPTION_EXPIRED' }, 403),
    ).toBe('Your ResNeo plan has ended, so changes are paused. Resubscribe under More, then Plan & payments, or ask the owner to.');
  });

  it('still prefers the billing codes over any detail', () => {
    expect(
      getApiErrorMessage(
        { error: 'Invalid request', code: 'VENUE_PAST_DUE', details: { fieldErrors: { x: ['y'] } } },
        400,
      ),
    ).toMatch(/^Your ResNeo payment did not go through.*More, then Plan & payments/);
  });
});

describe('a refusal with a message and no error (web review 22 Nov 2026, APP-7)', () => {
  it('shows the message the server sent, never "Request failed (402)"', () => {
    expect(getApiErrorMessage({ code: 'CARD_DECLINED', message: 'The bank declined the card.' }, 402)).toBe(
      'The bank declined the card.',
    );
    expect(getApiErrorMessage({ code: 'NOTHING_TO_CHARGE', message: 'There is nothing left to charge.' }, 409)).toBe(
      'There is nothing left to charge.',
    );
  });

  it('still falls back when there is nothing to say', () => {
    expect(getApiErrorMessage({ code: 'X', message: '  ' }, 402)).toBe(FRIENDLY_REQUEST_FAILED);
    expect(getApiErrorMessage(null, 500)).toBe(FRIENDLY_SERVER_ERROR);
    expect(getApiErrorMessage({}, 403)).toBe('You do not have permission for this action.');
  });
});
