import { act, renderHook } from '@testing-library/react-native';

import type { ManagedService } from '@/types/services-manage';

import { blankForm, formFromService } from './service-form';
import { useServiceEditForm } from './useServiceEditForm';

const SERVICE = {
  id: 's1',
  name: 'Balayage',
  duration_minutes: 120,
  processing_time_blocks: [{ id: 'pb', start_minute: 90, duration_minutes: 30 }],
} as ManagedService;

describe('useServiceEditForm', () => {
  it('opens empty, as the screen did before any form was opened', async () => {
    const { result } = await renderHook(() => useServiceEditForm());
    expect(result.current.name).toBe('');
    expect(result.current.duration).toBe('');
    expect(result.current.recordTemplate).toBeNull();
    expect(result.current.processingFitDuration).toBeNull();
  });

  it('fills every value at once with applyForm', async () => {
    const { result } = await renderHook(() => useServiceEditForm());
    const form = formFromService(SERVICE, ['cal-a']);
    await act(async () => result.current.applyForm(form));
    const { applyForm: _a, handleDurationChange: _h, isChanged: _c, ...state } = result.current;
    const values = Object.fromEntries(Object.entries(state).filter(([key]) => !/^set[A-Z]/.test(key)));
    expect(values).toEqual(form);
  });

  it('re-fits the processing periods when the length changes, and ignores a length under 5', async () => {
    const { result } = await renderHook(() => useServiceEditForm());
    await act(async () => result.current.applyForm(formFromService(SERVICE, [])));
    await act(async () => result.current.handleDurationChange('3'));
    expect(result.current.duration).toBe('3');
    expect(result.current.processingFitDuration).toBe(120);
    await act(async () => result.current.handleDurationChange('150'));
    expect(result.current.duration).toBe('150');
    expect(result.current.processingFitDuration).toBe(150);
    // A tail keeps its distance from the end.
    expect(result.current.processingDrafts.map((d) => [d.start, d.duration])).toEqual([['120', '30']]);
  });

  it('knows whether anything changed since it opened, whatever order the calendars are in', async () => {
    const { result } = await renderHook(() => useServiceEditForm());
    expect(result.current.isChanged).toBe(false);
    await act(async () => result.current.applyForm(formFromService(SERVICE, ['cal-a', 'cal-b'])));
    expect(result.current.isChanged).toBe(false);

    await act(async () => result.current.setName('Balayage and toner'));
    expect(result.current.isChanged).toBe(true);
    await act(async () => result.current.setName('Balayage'));
    expect(result.current.isChanged).toBe(false);

    // Off and on again: the same calendars in another order.
    await act(async () => result.current.setPractitionerIds(['cal-b', 'cal-a']));
    expect(result.current.isChanged).toBe(false);
    // Opening an option's card is not a change.
    await act(async () => result.current.setExpandedVariantKey('v1'));
    expect(result.current.isChanged).toBe(false);

    await act(async () => result.current.setPractitionerIds(['cal-b']));
    expect(result.current.isChanged).toBe(true);
    // Filled again, as after a save elsewhere: nothing typed yet.
    await act(async () => result.current.applyForm(formFromService(SERVICE, ['cal-b'])));
    expect(result.current.isChanged).toBe(false);
  });

  it('starts a new service from blankForm', async () => {
    const { result } = await renderHook(() => useServiceEditForm());
    await act(async () => result.current.applyForm(blankForm(['cal-a'])));
    expect(result.current.duration).toBe('30');
    expect(result.current.practitionerIds).toEqual(['cal-a']);
  });
});
