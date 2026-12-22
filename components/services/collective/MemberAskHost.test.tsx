/**
 * After Set up with AI, a member's new services are not on the collective page (CO-5): one question
 * asks its host for them all, and only for the ones the set-up added that are not there or asked for.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { ManagedService } from '@/types/services-manage';

type Options = { onSuccess?: () => void };
const mockSuggest = { mutate: jest.fn(), reset: jest.fn(), isPending: false, isError: false, error: null };
jest.mock('@/lib/queries/useCollectiveCurate', () => ({ useSuggestServices: () => mockSuggest }));
jest.mock('@/lib/queries/useCollectiveServiceTools', () => ({
  useSuggestService: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  refusalText: (_error: unknown, fallback: string) => fallback,
}));

import { MemberAskHostNotes, useMemberAskHost } from './MemberAskHost';

const collective = { id: 'col-1', name: 'Northside', hostVenueName: 'Bright Cuts', isHost: false, heldBack: true };
const service = (id: string, role: 'parked' | 'replica' = 'parked') => ({ id, name: id, collective: { role } }) as unknown as ManagedService;

function Screen({ setupOpen, services, asked = [], host = false }: { setupOpen: boolean; services: ManagedService[]; asked?: string[]; host?: boolean }) {
  const member = useMemberAskHost({ collective: host ? null : collective, services, suggestedIds: new Set(asked), setupOpen });
  return <MemberAskHostNotes member={member} />;
}

const before = [service('old')];
const after = [...before, service('new-1'), service('new-2'), service('asked'), service('copy', 'replica')];
const ASK = 'Ask Bright Cuts to add them';

async function runSetup(props: { host?: boolean } = {}) {
  const view = await render(<Screen setupOpen={false} services={before} {...props} />);
  await view.rerender(<Screen setupOpen services={before} {...props} />);
  await view.rerender(<Screen setupOpen services={after} asked={['asked']} {...props} />);
  expect(screen.queryByText(ASK)).toBeNull();
  await view.rerender(<Screen setupOpen={false} services={after} asked={['asked']} {...props} />);
}

beforeEach(() => {
  mockSuggest.mutate.mockReset();
});

describe('MemberAskHostNotes after Set up with AI', () => {
  it('asks for what the set-up added once it closes, in one go, and says so', async () => {
    mockSuggest.mutate.mockImplementation((_input: unknown, options: Options) => options.onSuccess?.());
    await runSetup();
    await act(async () => {
      fireEvent.press(screen.getByText(ASK));
    });
    expect(mockSuggest.mutate.mock.calls[0]![0]).toEqual({ collectiveId: 'col-1', serviceIds: ['new-1', 'new-2'] });
    expect(screen.getByText('We have asked Bright Cuts to add them.')).toBeTruthy();
    expect(screen.queryByText(ASK)).toBeNull();
  });

  it('goes away on Not now, having asked nobody', async () => {
    await runSetup();
    await act(async () => {
      fireEvent.press(screen.getByText('Not now'));
    });
    expect(screen.queryByText(ASK)).toBeNull();
    expect(mockSuggest.mutate).not.toHaveBeenCalled();
  });

  it('says nothing at the host, or outside a collective', async () => {
    await runSetup({ host: true });
    expect(screen.queryByText(ASK)).toBeNull();
  });
});
