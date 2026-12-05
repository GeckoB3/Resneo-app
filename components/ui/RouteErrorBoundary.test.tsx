/**
 * The layouts' route-level ErrorBoundary reports the crash (expo-router's stock one told no one)
 * and shows the friendly "Try again" screen (codebase health review, 5 Dec 2026, item 3.2).
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { createRouteErrorBoundary } from '@/components/ui/RouteErrorBoundary';
import { captureException } from '@/lib/observability';

jest.mock('@/lib/observability', () => ({ captureException: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('expo-router', () => ({ usePathname: () => '/booking/9f1c2b3a-1111-4222-8333-444455556666' }));

const mockCapture = captureException as jest.MockedFunction<typeof captureException>;

beforeEach(() => mockCapture.mockReset());

describe('createRouteErrorBoundary', () => {
  it('reports the error once with the layout and the screen path, ids taken out', async () => {
    const Boundary = createRouteErrorBoundary('(app)');
    const error = new Error('Cannot read properties of undefined');
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await render(<Boundary error={error} retry={jest.fn(async () => {})} />);

    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(mockCapture).toHaveBeenCalledWith(error, {
      scope: 'react-render',
      label: '(app)',
      route: '/booking/:id',
    });
  });

  it('shows the friendly screen, and Try again re-renders the route', async () => {
    const Boundary = createRouteErrorBoundary('root');
    const retry = jest.fn(async () => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await render(<Boundary error={new Error('Boom')} retry={retry} />);

    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.getByText('Something went wrong showing this screen. Boom')).toBeTruthy();
    fireEvent.press(screen.getByText('Try again'));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
