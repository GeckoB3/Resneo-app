import { useCallback } from 'react';

import { useAccessToken } from '@/lib/queries/useAccessToken';
import { useWebDashboardLink } from '@/lib/sites/useWebDashboardLink';
import {
  OPEN_WEB_FAILED_MESSAGE,
  OPEN_WEB_OFFLINE_MESSAGE,
  openWebDashboard,
} from '@/lib/web/openWebDashboard';

/**
 * `(urlOrPath) => void`: open a web page in the in-app browser, already signed in where it needs a
 * session (AP-8, `lib/web/openWebDashboard.ts`), naming this screen's site as `useWebDashboardLink`
 * does. Falls back quietly to opening the page unauthenticated; says something only when the phone
 * is offline or no browser would open, through `onProblem` (a toast, or the screen's inline error).
 * Needs VenueProvider.
 */
export function useOpenWebDashboard(onProblem: (message: string) => void): (urlOrPath: string) => void {
  const siteLink = useWebDashboardLink();
  // Also keeps the shared token cache warm, so the hand-off has a token to send.
  const accessToken = useAccessToken();
  return useCallback(
    (urlOrPath: string) => {
      void openWebDashboard(siteLink(urlOrPath), { accessToken }).then((result) => {
        if (result === 'offline') onProblem(OPEN_WEB_OFFLINE_MESSAGE);
        else if (result === 'failed') onProblem(OPEN_WEB_FAILED_MESSAGE);
      });
    },
    [siteLink, onProblem, accessToken],
  );
}
