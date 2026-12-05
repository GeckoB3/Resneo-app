import type { ErrorBoundaryProps } from 'expo-router';
import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { ErrorState } from '@/components/ui/ErrorState';
import { captureException } from '@/lib/observability';
import { routePathWithoutIds } from '@/lib/observability/api-failure-reporting';
import { useTheme } from '@/theme/useTheme';

/**
 * A route-level `ErrorBoundary` for expo-router layouts that REPORTS the crash.
 *
 * expo-router wraps a route in its exported `ErrorBoundary`. The stock one it ships shows the error
 * but tells no one, so a screen that crashed on a phone never reached Sentry unless the screen had
 * wrapped itself in `components/ui/ErrorBoundary` (only the calendar and appointments tabs did).
 * This one reports with the layout and the screen's path (ids taken out), then shows the same
 * friendly "Try again" screen as `ErrorBoundary`. It works without Sentry: `captureException`
 * falls back to the console.
 *
 * Usage, in a layout file:
 *   export const ErrorBoundary = createRouteErrorBoundary('(app)');
 */
export function createRouteErrorBoundary(layout: string) {
  function RouteErrorBoundary({ error, retry }: ErrorBoundaryProps) {
    const { colors } = useTheme();
    const pathname = usePathname();

    useEffect(() => {
      captureException(error, {
        scope: 'react-render',
        label: layout,
        route: pathname ? routePathWithoutIds(pathname) : null,
      });
      if (__DEV__) {
        console.error(`[RouteErrorBoundary:${layout}]`, error);
      }
      // One report per error caught; the path is read when it was caught.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [error]);

    return (
      <View style={[styles.fill, { backgroundColor: colors.background }]}>
        <ErrorState
          message={`Something went wrong showing this screen. ${error?.message ?? ''}`.trim()}
          onRetry={() => {
            void retry();
          }}
        />
      </View>
    );
  }
  RouteErrorBoundary.displayName = `RouteErrorBoundary(${layout})`;
  return RouteErrorBoundary;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
