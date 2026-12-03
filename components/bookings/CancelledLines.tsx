import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { showCancelledLabel, splitCancelledLines, type CancelledLines } from '@/lib/bookings/cancelled-lines';
import { spacing } from '@/theme/index';

/** Kept for the rest of this app session, so the choice survives leaving the tab (as the web's browser memory). */
let sessionShown = false;

export type CancelledLinesState<T> = CancelledLines<T> & {
  shown: boolean;
  setShown: (shown: boolean) => void;
  /** The Cancelled status filter is on: the rows are cancelled ones, so no toggle. */
  filterOn: boolean;
};

/** DD-17: the Appointments tab's rows with cancelled ones held back until asked for. */
export function useCancelledLines<T extends { status: string }>(rows: readonly T[], cancelledFilterOn: boolean): CancelledLinesState<T> {
  const [shown, setShownState] = useState(sessionShown);
  const split = useMemo(() => splitCancelledLines(rows, shown || cancelledFilterOn), [rows, shown, cancelledFilterOn]);
  return {
    ...split,
    shown,
    filterOn: cancelledFilterOn,
    setShown: (next: boolean) => {
      sessionShown = next;
      setShownState(next);
    },
  };
}

/** "Show cancelled (4)" / "Hide cancelled". Nothing when there are none or the Cancelled filter is on. */
export function ShowCancelledToggle<T>({ lines }: { lines: CancelledLinesState<T> }) {
  if (lines.filterOn || lines.cancelledCount === 0) return null;
  return (
    <View style={styles.row} testID="show-cancelled-toggle">
      <Chip
        label={showCancelledLabel(lines.shown, lines.cancelledCount)}
        selected={lines.shown}
        onPress={() => lines.setShown(!lines.shown)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: spacing.base, paddingTop: spacing.xs },
});

/** Test seam: start each test hidden. */
export function __resetCancelledLinesForTests(): void {
  sessionShown = false;
}
