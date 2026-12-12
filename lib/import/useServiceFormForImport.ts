import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { takeServiceFormRequest, type ServiceFormRequest } from '@/lib/import/service-handoff';

/** How long a closing sheet takes to leave before the screen under it may go. */
const SHEET_LEAVES_MS = 350;

/**
 * The Services screen opened from Check your services in a data import (`?for=import`): opens the
 * form it asked for once the services and calendars have loaded (a new service starts with every
 * calendar ticked), and goes back to the import when that closes.
 * `open` answers false when the service has gone, and the import comes straight back.
 */
export function useServiceFormForImport(asked: boolean, loaded: boolean, open: (request: ServiceFormRequest) => boolean) {
  const request = useRef<ServiceFormRequest | null>(null);
  const taken = useRef(false);
  const close = () => {
    if (!request.current) return;
    request.current = null;
    setTimeout(() => router.back(), SHEET_LEAVES_MS);
  };
  useEffect(() => {
    if (taken.current || !asked || !loaded) return;
    taken.current = true;
    const waiting = takeServiceFormRequest();
    request.current = waiting;
    // Out of the effect, so the sheet opens after layout.
    if (waiting) {
      requestAnimationFrame(() => {
        if (!open(waiting)) close();
      });
    }
    // Once: both are new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, loaded]);

  return {
    /** A new service was saved: the import matches it to the name it was made for. */
    created: (serviceId: string) => {
      if (request.current?.kind === 'create') request.current.onCreated(serviceId);
    },
    /** Back to the import, when it opened what is closing. */
    close,
  };
}
