import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard } from 'react-native';

import { DiscardQuestion, type DiscardCopy } from '@/components/ui/DiscardQuestion';
import { Sheet, type SheetDiscardPrompt } from '@/components/ui/Sheet';
import { usePreventLeave } from '@/lib/navigation/usePreventLeave';

/**
 * Asking before unsaved work is lost (UX audit RE-9, AS-2, AS-3). Two hooks, one question:
 *
 * - `useDiscardGuard` for a SHEET: the X, a tap on the dimmed area, the handle, a drag down and
 *   Android Back.
 * - `useLeaveGuard` for a SCREEN: the header's back button, Android Back, the iOS swipe back, a
 *   modal screen dragged down, and any `router.back()` or `router.replace()`.
 *
 * Both ask only while `dirty` is true, so a form nobody touched closes at once as before. Work out
 * `dirty` by comparing with what the form opened with, not by "has been typed in".
 */

type SheetGuardOptions = DiscardCopy & {
  /** Something in the form differs from what it opened with. */
  dirty: boolean;
  /** Closes the sheet and clears the form. */
  onClose: () => void;
  /** A save is running: closing is ignored until it has answered. */
  busy?: boolean;
};

export type SheetDiscardGuard = {
  /** Spread onto the `Sheet`: `<Sheet visible={open} {...guard.sheetProps}>`. */
  sheetProps: { onClose: () => void; discardPrompt: SheetDiscardPrompt };
  /** For the sheet's own X, Cancel or Close button: asks first when there is something to lose. */
  requestClose: () => void;
};

export function useDiscardGuard({ dirty, onClose, busy = false, ...copy }: SheetGuardOptions): SheetDiscardGuard {
  const [asking, setAsking] = useState(false);
  // Saved or put back while the question was up: it is answered, so the next edit does not raise it.
  if (asking && !dirty) setAsking(false);

  function requestClose() {
    if (busy) return;
    if (!dirty) {
      setAsking(false);
      onClose();
      return;
    }
    Keyboard.dismiss();
    setAsking(true);
  }

  return {
    requestClose,
    sheetProps: {
      onClose: requestClose,
      discardPrompt: {
        ...copy,
        visible: asking && dirty,
        onKeep: () => setAsking(false),
        onDiscard: () => {
          setAsking(false);
          onClose();
        },
      },
    },
  };
}

/**
 * For a screen that compares its form with what it last READ: after a save there is a moment
 * before the new values are read back, when the form still looks changed. `[saved, markSaved]`
 * remembers what was just saved, so leaving in that moment does not ask.
 *
 *   const [justSaved, markSaved] = useJustSaved(JSON.stringify(draft));
 *   const guard = useLeaveGuard({ dirty: hasChanges && !justSaved });
 *
 * Call `markSaved()` once the save has gone through, from the handler that started it.
 */
export function useJustSaved(form: string): [boolean, () => void] {
  const [saved, setSaved] = useState<string | null>(null);
  return [saved === form, () => setSaved(form)];
}

/**
 * Whether a sheet's form differs from what it opened with, for the many sheets that fill their
 * form in an effect when they open.
 *
 *   const changed = useChangedSinceOpen(target, JSON.stringify([name, price]));
 *
 * `opened` is whatever that effect watches (the target, or `visible`): null or false while closed.
 */
export function useChangedSinceOpen(opened: unknown, form: string): boolean {
  const [start, setStart] = useState<{ opened: unknown; form: string | null }>({ opened: null, form: null });

  // Runs in the same pass as the sheet's own effect, so by the next render the form is filled in
  // and can be remembered below.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new opening starts a new comparison
    setStart({ opened, form: null });
  }, [opened]);

  const ready = Boolean(opened) && start.opened === opened;
  if (ready && start.form === null) setStart({ opened, form });
  return ready && start.form !== null && start.form !== form;
}

export type LeaveGuard = {
  /** Render it anywhere in the screen: the question. */
  dialog: ReactNode;
  /**
   * Leave without being asked, after a save: `guard.leave(() => router.back())`. Not needed when
   * `dirty` is already false by the time you navigate.
   */
  leave: (navigate: () => void) => void;
};

export function useLeaveGuard({ dirty, ...copy }: DiscardCopy & { dirty: boolean }): LeaveGuard {
  /** Closes the screen after all, while the question is up. */
  const [stopped, setStopped] = useState<{ leave: () => void } | null>(null);
  const mayLeave = useRef(false);
  // As for a sheet: saved while the question was up, so the next edit does not raise it again.
  if (stopped !== null && !dirty) setStopped(null);

  // Leaving was allowed once, for the work that was saved then. New changes are asked about again.
  useEffect(() => {
    if (!dirty) mayLeave.current = false;
  }, [dirty]);

  usePreventLeave(dirty, (leave) => {
    if (mayLeave.current) {
      leave();
      return;
    }
    Keyboard.dismiss();
    setStopped({ leave });
  });

  return {
    leave: (navigate) => {
      mayLeave.current = true;
      navigate();
    },
    dialog: (
      <Sheet visible={stopped !== null && dirty} onClose={() => setStopped(null)}>
        <DiscardQuestion
          {...copy}
          onKeep={() => setStopped(null)}
          onDiscard={() => {
            setStopped(null);
            mayLeave.current = true;
            stopped?.leave();
          }}
        />
      </Sheet>
    ),
  };
}
