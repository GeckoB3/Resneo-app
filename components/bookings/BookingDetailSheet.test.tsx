/**
 * The booking sheet draws no action of its own. Its fixed bottom bar (DD-16) is the BODY's: the
 * panel (`BookingDetailContent`) decides the one next step, visit-aware (a multi-service visit's
 * Start and Complete stay on its rows, which the sheet's own bar got wrong until it was removed on
 * 2026-09-10), and hands it to the sheet through the action bar slot, drawn after the scroll. The
 * Sheet pads the bottom safe area, so the bar clears Android's navigation bar. Above it, Undo after
 * Cancel, No-show and Complete (DD-3).
 *
 * These tests pin that: no sheet-level status action, the undo bar from the status flow, and the
 * body not re-rendering when the keyboard toggles (there is no keyboard subscription to do so).
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));

// Render Sheet children inline when visible (avoids gesture-handler/Modal).
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});

// The body is the expensive tree this change exists to protect. Counting its
// renders is the actual assertion.
const mockContentRender = jest.fn();
jest.mock('@/components/bookings/BookingDetailContent', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    BookingDetailContent: (props: Record<string, unknown>) => {
      mockContentRender(props);
      return React.createElement(Text, null, '__detail_body__');
    },
  };
});

jest.mock('@/components/bookings/sheet-scroll-context', () => ({
  useSheetKeyboardScroll: () => ({ onScroll: jest.fn(), spacerStyle: {} }),
}));

// "Pending" is the status whose primary action is plain "Accept"; "Booked"
// maps to Seat/Start, which the appointment branch relabels.
const mockBooking = {
  id: 'bk-1',
  status: 'Pending',
  booking_date: '2026-08-10',
  booking_time: '09:00',
  booking_model: 'unified_scheduling',
};
jest.mock('@/lib/queries/useBookingDetail', () => ({
  // The hook resolves to the booking itself, not a { booking } envelope.
  useBookingDetail: () => ({
    data: mockBooking,
    isLoading: false,
    isError: false,
    error: null,
    isPlaceholderData: false,
    refetch: jest.fn(),
  }),
}));
jest.mock('@/lib/queries/useDashboardHome', () => ({
  useDashboardHome: () => ({ data: { pricing_tier: 'appointments', booking_model: 'unified_scheduling', enabled_models: [] } }),
}));
jest.mock('@/lib/queries/useStaffMe', () => ({
  useStaffMe: () => ({ data: { staff: { role: 'admin' } } }),
}));
// The status flow (PATCH, unpaid guard, Undo) has its own suite; here it is a stable stub whose
// pending undo a test can set.
let mockPendingUndo: unknown = null;
const mockFlow = {
  handleStatusChange: jest.fn(),
  actionLoading: false,
  guardSheet: null,
  undo: jest.fn(),
  sendNow: jest.fn(),
};
jest.mock('@/components/bookings/detail/useBookingStatusFlow', () => ({
  useBookingStatusFlow: () => ({ ...mockFlow, pendingUndo: mockPendingUndo }),
}));
jest.mock('@/components/bookings/detail/useBookingDetailRefresh', () => ({
  useBookingDetailRefresh: () => ({ refreshing: false, onRefresh: jest.fn() }),
}));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: { pricing_tier: 'appointments', booking_model: 'unified_scheduling', enabled_models: [] } }),
}));
jest.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));

import { BookingDetailSheet } from '@/components/bookings/BookingDetailSheet';

/**
 * Capture what the component subscribes, and fire it by hand. `Keyboard.emit`
 * is not exposed by the jest-expo mock, and going through the real emitter
 * would couple this suite to RN internals.
 */
type KeyboardEventName = 'keyboardDidShow' | 'keyboardDidHide';
const listeners: Record<KeyboardEventName, Set<() => void>> = {
  keyboardDidShow: new Set(),
  keyboardDidHide: new Set(),
};

beforeEach(() => {
  mockPendingUndo = null;
  listeners.keyboardDidShow.clear();
  listeners.keyboardDidHide.clear();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((
    event: KeyboardEventName,
    callback: () => void,
  ) => {
    listeners[event]?.add(callback);
    return { remove: () => listeners[event]?.delete(callback) };
  }) as never);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function emitKeyboard(event: KeyboardEventName) {
  await act(async () => {
    for (const callback of listeners[event]) callback();
  });
}

function renderSheet() {
  return render(<BookingDetailSheet bookingId="bk-1" onClose={jest.fn()} />);
}

/**
 * A linked venue's booking opens the same sheet and hands the grant to the
 * body, which decides what to offer (web: no actions bar on a view-only link).
 */
describe('BookingDetailSheet for a linked booking', () => {
  function renderLinked(act: 'none' | 'edit_existing' | 'create_edit_cancel') {
    return render(
      <BookingDetailSheet
        bookingId="bk-1"
        onClose={jest.fn()}
        linked={{ act, venueId: 'v1', venueName: 'light2', pii: true }}
      />,
    );
  }

  it('names the venue and hands the body the link, never a bar-level action', async () => {
    await act(async () => {
      renderLinked('none');
    });
    expect(screen.getByText('Linked · light2')).toBeTruthy();
    expect(screen.queryByText('Accept')).toBeNull();
    const props = mockContentRender.mock.calls.at(-1)![0] as { linked?: { act: string }; showPrimaryAction?: boolean };
    expect(props.linked?.act).toBe('none');
    expect(props.showPrimaryAction).not.toBe(false);
  });
});

describe('BookingDetailSheet draws no status action of its own', () => {
  it('leaves the primary action to the body', async () => {
    await act(async () => {
      renderSheet();
    });
    // "Pending" would offer Accept as its primary action; the sheet itself draws none.
    expect(screen.queryByText('Accept')).toBeNull();
    expect(screen.getByText('__detail_body__')).toBeTruthy();
    const props = mockContentRender.mock.calls.at(-1)![0] as { showPrimaryAction?: boolean };
    expect(props.showPrimaryAction).not.toBe(false);
  });

  it('does NOT re-render the detail body when the keyboard toggles', async () => {
    await act(async () => {
      renderSheet();
    });
    mockContentRender.mockClear();

    await emitKeyboard('keyboardDidShow');
    await emitKeyboard('keyboardDidHide');
    await emitKeyboard('keyboardDidShow');
    await emitKeyboard('keyboardDidHide');

    expect(mockContentRender).not.toHaveBeenCalled();
  });

  it('pulls to refresh the booking (AP-10)', async () => {
    await act(async () => {
      renderSheet();
    });
    // The body's nearest scrolling ancestor carries the refresh control.
    type Node = { props: Record<string, unknown>; parent: Node | null };
    let node = screen.getByText('__detail_body__') as unknown as Node | null;
    while (node && !node.props.refreshControl) node = node.parent;
    expect(node?.props.refreshControl).toBeTruthy();
  });

  it('hands the body the status flow', async () => {
    await act(async () => {
      renderSheet();
    });
    const props = mockContentRender.mock.calls.at(-1)![0] as { onStatusChange?: unknown };
    expect(props.onStatusChange).toBe(mockFlow.handleStatusChange);
  });
});

describe('Undo after a status change (DD-3)', () => {
  it('shows nothing when there is nothing to undo', async () => {
    await act(async () => {
      renderSheet();
    });
    expect(screen.queryByTestId('booking-undo-bar')).toBeNull();
  });

  it('shows Undo and Send now for a cancel whose message is held', async () => {
    mockPendingUndo = { kind: 'cancel', bookingId: 'bk-1', notifyDeferred: true, expiresAt: Date.now() + 60_000 };
    await act(async () => {
      renderSheet();
    });
    expect(screen.getByText('Appointment cancelled.')).toBeTruthy();
    expect(screen.getByText(/We'll message the client in (59|60) seconds\./)).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText('Undo'));
    });
    expect(mockFlow.undo).toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByText('Send now'));
    });
    expect(mockFlow.sendNow).toHaveBeenCalled();
  });

  it('says nothing about sending when the server sent the message already', async () => {
    mockPendingUndo = { kind: 'cancel', bookingId: 'bk-1', notifyDeferred: false, expiresAt: Date.now() + 10_000 };
    await act(async () => {
      renderSheet();
    });
    expect(screen.getByText('Appointment cancelled.')).toBeTruthy();
    expect(screen.queryByText('Send now')).toBeNull();
    expect(screen.queryByText(/message the client/)).toBeNull();
  });

  it.each([
    ['no_show', 'Marked as no-show.'],
    ['complete', 'Marked complete.'],
  ])('offers Undo after %s', async (kind, words) => {
    mockPendingUndo = { kind, bookingId: 'bk-1', notifyDeferred: false, expiresAt: Date.now() + 10_000 };
    await act(async () => {
      renderSheet();
    });
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByText('Undo')).toBeTruthy();
  });
});
