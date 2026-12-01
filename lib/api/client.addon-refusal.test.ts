/**
 * Web R1122-WORD (APP-3): a refused add-on choice reached staff as the raw code
 * "INVALID_ADDON_SELECTION" (the create and change routes put the code in `error`).
 */
import { getApiErrorMessage } from '@/lib/api/client';

jest.mock('@/lib/env', () => ({ getApiUrl: () => 'https://api.test', getWebUrl: () => 'https://web.test' }));

describe('getApiErrorMessage: a refused add-on choice', () => {
  it('says what to do in words, not the code', () => {
    const msg = getApiErrorMessage({ error: 'INVALID_ADDON_SELECTION', details: [{ group_id: 'g1' }] }, 400);
    expect(msg).toBe('One of the add-ons can no longer be chosen. Go back and pick the add-ons again.');
  });

  it('newer web builds send a sentence with the code in `code`: still the same words, not the detail list', () => {
    const msg = getApiErrorMessage(
      {
        error: 'One of the extras you chose is no longer available. Please choose again.',
        code: 'INVALID_ADDON_SELECTION',
        details: ['Unknown or unavailable add-on: a1'],
      },
      400,
    );
    expect(msg).toBe('One of the add-ons can no longer be chosen. Go back and pick the add-ons again.');
  });
});
