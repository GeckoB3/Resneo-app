import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';

import { importErrorMessage } from '@/lib/import/api';
import { AutosaveQueue, type AutosaveState } from '@/lib/import/autosave-queue';
import { setImportLeaveGuard } from '@/lib/import/leave-guard';

/**
 * Saves an import step's edits as they are made (web `useImportAutosave`; review U6, U7), and before
 * the step is left by its own buttons, the step bar or the phone's Back.
 */
export function useImportAutosave<T>(save: (value: T) => Promise<void>) {
  const router = useRouter();
  const [state, setState] = useState<AutosaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [queue] = useState(
    () =>
      new AutosaveQueue<T>(
        async () => undefined,
        (next, e) => {
          setState(next);
          setError(next === 'failed' ? importErrorMessage(e, 'Your changes were not saved. Check your connection, then try again.') : null);
        },
      ),
  );

  useEffect(() => queue.saveWith(save));
  useEffect(() => setImportLeaveGuard(() => queue.flush()), [queue]);
  useEffect(
    () => () => {
      void queue.flush();
    },
    [queue],
  );

  /** Saves anything still waiting, then goes. Stays, saying why, when it cannot. */
  async function leaveTo(href: Href) {
    setLeaving(true);
    if (await queue.flush()) router.push(href);
    setLeaving(false);
  }

  return { queue, state, error, leaving, leaveTo };
}

export function savedWords(state: AutosaveState): string {
  return state === 'saving' ? 'Saving…' : state === 'saved' ? 'All changes saved' : 'Not saved';
}
