/**
 * Offline in the app (web UX review AP-7). The banner used to sit in the tabs layout, so booking
 * detail, Checkout and New booking said nothing offline. It is drawn by the staff (app) layout now,
 * above every staff screen, and the screens below read their safe area from a nested provider so
 * the top inset is not counted twice while it shows. Read from the source for the placement (the
 * layouts need a whole app around them); the banner itself is rendered.
 */
import { render, screen } from '@testing-library/react-native';

let mockConnected: boolean | null = true;
jest.mock('@react-native-community/netinfo', () => ({ useNetInfo: () => ({ isConnected: mockConnected }) }));

import { OfflineBanner } from '@/components/ui/OfflineBanner';

declare const __dirname: string;
const { readFileSync } = require('fs') as { readFileSync: (p: string, e: string) => string };
const { join } = require('path') as { join: (...p: string[]) => string };
const ROOT = join(__dirname, '..', '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

describe('where the offline banner is drawn', () => {
  it('is in the (app) layout, above every staff screen, with a nested safe area below it', () => {
    const layout = read('app/(app)/_layout.tsx');
    const banner = layout.indexOf('<OfflineBanner />');
    const provider = layout.indexOf('<SafeAreaProvider');
    const stack = layout.indexOf('<Stack');
    expect(banner).toBeGreaterThan(0);
    expect(provider).toBeGreaterThan(banner);
    expect(stack).toBeGreaterThan(provider);
  });

  it('is no longer in the tabs layout (it would show twice)', () => {
    expect(read('app/(app)/(tabs)/_layout.tsx')).not.toContain('<OfflineBanner');
  });
});

describe('OfflineBanner', () => {
  it('shows only when the phone says it is offline', async () => {
    mockConnected = false;
    await render(<OfflineBanner />);
    expect(screen.getByText("You're offline. Changes won't save until you reconnect.")).toBeTruthy();
  });

  it('shows nothing online, or before the first reading', async () => {
    mockConnected = null;
    await render(<OfflineBanner />);
    expect(screen.queryByText(/offline/)).toBeNull();
  });
});
