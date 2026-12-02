/**
 * Ready to pay's status words (`GET /api/venue/pos/queue`): `ended` (web DD-13, Phase 1) reads as
 * Finished, and a status this build does not know never throws.
 */
import { posCopy } from '@/lib/pos/copy';
import { queueStatusCopyId } from '@/lib/pos/queue-status';

describe('queueStatusCopyId', () => {
  it.each([
    ['arrived', 'Arrived'],
    ['started', 'In progress'],
    ['completed', 'Completed'],
    ['ended', 'Finished'],
  ])('%s reads as %s', (status, words) => {
    expect(posCopy(queueStatusCopyId(status))).toBe(words);
  });

  it('reads an unknown or missing status as Arrived', () => {
    expect(posCopy(queueStatusCopyId('something_new'))).toBe('Arrived');
    expect(posCopy(queueStatusCopyId(undefined))).toBe('Arrived');
    expect(posCopy(queueStatusCopyId(null))).toBe('Arrived');
  });
});
