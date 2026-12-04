import { act, renderHook } from '@testing-library/react-native';

import { usePullToRefresh } from '@/lib/queries/usePullToRefresh';

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('usePullToRefresh', () => {
  it('spins only from a pull until the refetch it started settles', async () => {
    const d = deferred();
    const refetch = jest.fn(() => d.promise);
    const { result } = await renderHook(() => usePullToRefresh(refetch));
    // A background poll never goes through the hook, so nothing spins.
    expect(result.current.refreshing).toBe(false);

    await act(async () => {
      result.current.onRefresh();
    });
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(result.current.refreshing).toBe(true);

    await act(async () => {
      d.resolve();
      await d.promise;
    });
    expect(result.current.refreshing).toBe(false);
  });

  it('stops spinning when the refetch fails', async () => {
    const d = deferred();
    const { result } = await renderHook(() => usePullToRefresh(() => d.promise));
    await act(async () => {
      result.current.onRefresh();
    });
    expect(result.current.refreshing).toBe(true);
    await act(async () => {
      d.reject(new Error('offline'));
      await d.promise.catch(() => undefined);
    });
    expect(result.current.refreshing).toBe(false);
  });

  it('calls the latest refetch it was given', async () => {
    const first = jest.fn(() => Promise.resolve());
    const second = jest.fn(() => Promise.resolve());
    const { result, rerender } = await renderHook(
      ({ fn }: { fn: () => Promise<void> }) => usePullToRefresh(fn),
      { initialProps: { fn: first } },
    );
    await rerender({ fn: second });
    await act(async () => {
      result.current.onRefresh();
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
