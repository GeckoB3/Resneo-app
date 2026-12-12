/** The Services form opened from a data import: what it opens, what it reports, and the way back. */
import { act, renderHook } from '@testing-library/react-native';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { back: () => mockBack() } }));

import { handOffToServiceForm, takeServiceFormRequest, type ServiceFormRequest } from '@/lib/import/service-handoff';
import { useServiceFormForImport } from '@/lib/import/useServiceFormForImport';
import { importFormValues } from '@/lib/services/new-service-form';

beforeEach(() => {
  jest.useFakeTimers();
  mockBack.mockClear();
  takeServiceFormRequest();
});
afterEach(() => jest.useRealTimers());

const open = async (answer: boolean, asked = true) => {
  const seen: ServiceFormRequest[] = [];
  const hook = await renderHook(() =>
    useServiceFormForImport(asked, true, (r) => {
      seen.push(r);
      return answer;
    }),
  );
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  return { seen, hook };
};

describe('useServiceFormForImport', () => {
  it('opens the service asked for, and goes back once when it closes', async () => {
    handOffToServiceForm({ kind: 'edit', serviceId: 's1' });
    const { seen, hook } = await open(true);
    expect(seen).toEqual([{ kind: 'edit', serviceId: 's1' }]);
    expect(mockBack).not.toHaveBeenCalled();
    hook.result.current.close();
    hook.result.current.close();
    jest.advanceTimersByTime(1000);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('reports a new service, with the form filled in from the file', async () => {
    const onCreated = jest.fn();
    const request = { kind: 'create' as const, name: 'Scalp Ritual', duration: '75', price: '40.00', calendarIds: ['cal-1'], onCreated };
    expect(importFormValues(request)).toEqual({ name: 'Scalp Ritual', duration: '75', processingFitDuration: 75, price: '40.00', practitionerIds: ['cal-1'] });
    handOffToServiceForm(request);
    const { hook } = await open(true);
    hook.result.current.created('new-1');
    expect(onCreated).toHaveBeenCalledWith('new-1');
  });

  it('comes straight back when the service has gone', async () => {
    handOffToServiceForm({ kind: 'edit', serviceId: 'gone' });
    await open(false);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the Services screen is opened any other way', async () => {
    const { seen, hook } = await open(true, false);
    hook.result.current.close();
    jest.advanceTimersByTime(1000);
    expect(seen).toEqual([]);
    expect(mockBack).not.toHaveBeenCalled();
  });
});
