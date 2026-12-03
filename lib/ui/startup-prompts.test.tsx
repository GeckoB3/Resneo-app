import { act, renderHook } from '@testing-library/react-native';

import {
  __resetStartupPromptsForTests,
  claimStartupPrompt,
  releaseStartupPrompt,
  useStartupPromptTurn,
} from '@/lib/ui/startup-prompts';

beforeEach(() => __resetStartupPromptsForTests());

describe('one start-up prompt at a time (AP-11)', () => {
  it('gives the turn to the first that asks and makes the other wait', () => {
    expect(claimStartupPrompt('tap-to-pay-intro')).toBe(true);
    expect(claimStartupPrompt('push-permission-ask')).toBe(false);
    releaseStartupPrompt('tap-to-pay-intro');
    expect(claimStartupPrompt('push-permission-ask')).toBe(true);
  });

  it('hands the turn on when the first lets go', async () => {
    const first = await renderHook(({ wants }: { wants: boolean }) => useStartupPromptTurn('tap-to-pay-intro', wants), {
      initialProps: { wants: true },
    });
    const second = await renderHook(() => useStartupPromptTurn('push-permission-ask', true));
    expect(first.result.current).toBe(true);
    expect(second.result.current).toBe(false);
    await act(async () => {
      await first.rerender({ wants: false });
    });
    expect(first.result.current).toBe(false);
    expect(second.result.current).toBe(true);
  });
});
