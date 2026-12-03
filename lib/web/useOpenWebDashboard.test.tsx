/**
 * AP-8: the screen hook names this screen's site and reports only offline and no-browser.
 */
import { act, renderHook } from '@testing-library/react-native';

const mockOpen = jest.fn();
jest.mock('@/lib/web/openWebDashboard', () => ({
  ...jest.requireActual('@/lib/web/openWebDashboard'),
  openWebDashboard: (...a: unknown[]) => mockOpen(...a),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'tok-1' }));
const mockVenueId = '5a000000-0000-4000-8000-00000000000a';
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: { id: mockVenueId } }) }));

import { OPEN_WEB_FAILED_MESSAGE, OPEN_WEB_OFFLINE_MESSAGE } from './openWebDashboard';
import { useOpenWebDashboard } from './useOpenWebDashboard';

async function press(result: string, path = '/dashboard/settings?tab=plan') {
  mockOpen.mockResolvedValue(result);
  const onProblem = jest.fn();
  const { result: hook } = await renderHook(() => useOpenWebDashboard(onProblem));
  await act(async () => {
    hook.current(path);
  });
  return onProblem;
}

beforeEach(() => mockOpen.mockReset());

it('opens the path with this site named and the current token', async () => {
  const onProblem = await press('signed-in');
  expect(mockOpen).toHaveBeenCalledWith(`/dashboard/settings?tab=plan&site=${mockVenueId}`, { accessToken: 'tok-1' });
  expect(onProblem).not.toHaveBeenCalled();
});

it('says nothing when it fell back to the page unauthenticated', async () => {
  expect(await press('unauthenticated')).not.toHaveBeenCalled();
});

it('reports offline and a browser that would not open', async () => {
  expect(await press('offline')).toHaveBeenCalledWith(OPEN_WEB_OFFLINE_MESSAGE);
  expect(await press('failed')).toHaveBeenCalledWith(OPEN_WEB_FAILED_MESSAGE);
});
