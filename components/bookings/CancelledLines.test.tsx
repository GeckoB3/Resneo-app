import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ShowCancelledToggle, useCancelledLines, __resetCancelledLinesForTests } from '@/components/bookings/CancelledLines';

const rows = [
  { id: 'a', status: 'Booked' },
  { id: 'b', status: 'Cancelled' },
];

function Harness({ filterOn = false }: { filterOn?: boolean }) {
  const lines = useCancelledLines(rows, filterOn);
  return (
    <>
      <ShowCancelledToggle lines={lines} />
      <Text testID="listed">{lines.visible.map((r) => r.id).join(',')}</Text>
      <Text testID="total">{String(lines.live.length)}</Text>
    </>
  );
}

beforeEach(() => __resetCancelledLinesForTests());

describe('Show cancelled on the Appointments tab (DD-17)', () => {
  it('starts hidden, shows them on a tap, and hides them again', async () => {
    await render(<Harness />);
    expect(screen.getByTestId('listed').props.children).toBe('a');
    expect(screen.getByTestId('total').props.children).toBe('1');
    await act(async () => {
      fireEvent.press(screen.getByText('Show cancelled (1)'));
    });
    expect(screen.getByTestId('listed').props.children).toBe('a,b');
    expect(screen.getByTestId('total').props.children).toBe('1');
    await act(async () => {
      fireEvent.press(screen.getByText('Hide cancelled'));
    });
    expect(screen.getByTestId('listed').props.children).toBe('a');
  });

  it('remembers the choice when the tab is opened again in the same session', async () => {
    const first = await render(<Harness />);
    await act(async () => {
      fireEvent.press(screen.getByText('Show cancelled (1)'));
    });
    await first.unmount();
    await render(<Harness />);
    expect(screen.getByTestId('listed').props.children).toBe('a,b');
  });

  it('offers no toggle while the Cancelled filter is on, and lists the cancelled rows', async () => {
    await render(<Harness filterOn />);
    expect(screen.queryByTestId('show-cancelled-toggle')).toBeNull();
    expect(screen.getByTestId('listed').props.children).toBe('a,b');
  });
});
