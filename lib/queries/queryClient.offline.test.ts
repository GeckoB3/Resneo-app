/**
 * UX audit RE-7: with no signal a write fails at once. It used to be held and sent when the signal
 * came back, so a booking the person had given up on could still be made.
 */
import { MutationObserver, onlineManager } from '@tanstack/react-query';

import { queryClient } from '@/lib/queries/queryClient';

afterEach(() => {
  onlineManager.setOnline(true);
  queryClient.clear();
});

it('tells the person at once, and sends nothing when the signal returns', async () => {
  onlineManager.setOnline(false);
  const send = jest.fn().mockRejectedValue(new Error('You seem to be offline.'));
  const book = new MutationObserver(queryClient, { mutationFn: send });
  await expect(book.mutate(undefined)).rejects.toThrow('You seem to be offline.');
  expect(book.getCurrentResult().isPaused).toBe(false);

  onlineManager.setOnline(true);
  await queryClient.resumePausedMutations();
  expect(send).toHaveBeenCalledTimes(1);
});
