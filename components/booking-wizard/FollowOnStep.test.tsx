/**
 * The follow-on step (web follow-on plan 4.1, 4.4; one question at a time from 16 Dec 2026): the
 * questions come one after another, a later one says why it was asked, a "Pick any" question says
 * each pick is its own appointment, staff can skip a question, and a full visit stops new picks.
 */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import React from 'react';

import { FollowOnStep, type FollowOnStepSection } from '@/components/booking-wizard/FollowOnStep';

const section = (id: string, over: Partial<FollowOnStepSection['question']['group']>, askedBecause: string | null) => ({
  question: {
    group: {
      id,
      prompt: null,
      selection_type: 'single' as const,
      required: false,
      trigger_service_ids: ['t'],
      offered_service_ids: ['a', 'b'],
      ...over,
    },
    afterServiceId: 't',
    choices: ['a', 'b'],
    chosen: [],
  },
  options: ['a', 'b'],
  askedBecause,
});

async function renderStep(visitCount: number, onToggle = jest.fn(), onContinue = jest.fn()) {
  await render(
    <FollowOnStep
      sections={[
        section('g1', { prompt: 'Would you like a cut after your colour?' }, null),
        section('g2', { selection_type: 'multi' }, 'Haircut'),
      ]}
      picks={{}}
      onToggle={onToggle}
      serviceCard={(id) => ({ name: id === 't' ? 'Full Head Foils' : id === 'a' ? 'Toner' : 'Gloss', durationMinutes: 15, priceLabel: '£10.00', description: null })}
      optionState={() => ({})}
      visitLabel={() => 'Full Head Foils'}
      visitCount={visitCount}
      onContinue={onContinue}
    />,
  );
  return onToggle;
}

describe('FollowOnStep', () => {
  it('asks one question at a time, and explains the second', async () => {
    const onContinue = jest.fn();
    await renderStep(1, jest.fn(), onContinue);
    expect(screen.getByText('Add a service that goes with Full Head Foils')).toBeTruthy();
    // The client's own question is for clients, not staff.
    expect(screen.queryByText('Would you like a cut after your colour?')).toBeNull();
    expect(screen.getByText('Question 1 of 2')).toBeTruthy();
    expect(screen.queryByTestId('follow-on-question-g2')).toBeNull();
    expect(screen.getAllByText('15 min')).toHaveLength(2);

    await fireEvent.press(screen.getByTestId('follow-on-continue'));
    const second = screen.getByTestId('follow-on-question-g2');
    expect(within(second).getByText('Add a service that goes with Full Head Foils')).toBeTruthy();
    expect(within(second).getByText('Asked because you added a Haircut.')).toBeTruthy();
    expect(within(second).getByText('Pick as many as you like. Each is booked as its own appointment.')).toBeTruthy();
    expect(onContinue).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('follow-on-back'));
    expect(screen.getByTestId('follow-on-question-g1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('follow-on-skip'));
    await fireEvent.press(screen.getByTestId('follow-on-continue'));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('says a full visit is full and stops new picks', async () => {
    const onToggle = await renderStep(4);
    expect(
      screen.getByText('Your visit already has 4 services, the most we can book together. Go back to remove one.'),
    ).toBeTruthy();
    await fireEvent.press(within(screen.getByTestId('follow-on-question-g1')).getByText('Toner'));
    expect(onToggle).not.toHaveBeenCalled();
  });
});
