/**
 * Joining a collective, "Your other services" (web `JoinServicesStep`, 2026-10-27): each is a tick
 * box, ticked by default so it is suggested to the host, with "Suggest them all to {host}" above
 * them. An unticked one is parked.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { JoinMeansStep } from '@/components/linked/setup/JoinMeansStep';
import { JoinServicesStep, JoinSummaryList } from '@/components/linked/setup/JoinSteps';
import { defaultJoinDraft, joinChoicesFrom, type JoinDraft } from '@/lib/linked/join-choices';
import type { JoinPreview } from '@/types/collectives';

const preview: JoinPreview = {
  consent_version: 'join-2026-09',
  collective_name: 'Northside',
  host_name: 'Host Business',
  blocked: null,
  services_to_set_up: 2,
  same_name: [],
  own_services: [
    { id: 'own-1', name: 'Hot towel' },
    { id: 'own-2', name: 'Kids cut' },
  ],
  forms: [],
  warnings: { no_stripe_paid_services: 0, form_services: 0, forms_off: false },
  other_models: null,
};

/** Every draft the step hands back, so a test can read what would be sent. */
const onDraft = jest.fn<void, [JoinDraft]>();
const lastDraft = () => onDraft.mock.calls.at(-1)?.[0] ?? null;

function Harness({ from = preview }: { from?: JoinPreview }) {
  const [draft, setDraft] = useState(() => defaultJoinDraft(from));
  return (
    <>
      <JoinServicesStep
        preview={from}
        draft={draft}
        onChange={(next) => {
          setDraft(next);
          onDraft(next);
        }}
        host="Host Business"
        collective="Northside"
      />
      <JoinSummaryList preview={from} draft={draft} host="Host Business" collective="Northside" />
    </>
  );
}

const checked = (label: string) => screen.getByLabelText(label).props.accessibilityState?.checked;

describe('JoinServicesStep, your other services', () => {
  beforeEach(() => {
    onDraft.mockClear();
  });

  it('ticks every one to be suggested by default, and says what that means', async () => {
    await render(<Harness />);
    expect(
      screen.getByText(
        'Ticked ones are suggested to Host Business, who can add them to the Northside page as they are, in one go. They all take bookings as usual until clients can book your business on that page. From then, any that are not on it are parked while you are part of Northside. Bookings already made for them are not changed.',
      ),
    ).toBeTruthy();
    expect(checked('Suggest them all to Host Business')).toBe(true);
    expect(checked('Suggest Hot towel to Host Business')).toBe(true);
    expect(checked('Suggest Kids cut to Host Business')).toBe(true);
    expect(screen.getByText('• Host Business will be asked to add 2 of your services.')).toBeTruthy();
  });

  it('parks an unticked one, and ticks or unticks them all at once', async () => {
    await render(<Harness />);
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Suggest Kids cut to Host Business'));
    });
    expect(checked('Suggest Kids cut to Host Business')).toBe(false);
    expect(checked('Suggest them all to Host Business')).toBe(false);
    expect(joinChoicesFrom(preview, lastDraft()!).own_service_choices).toEqual([
      { service_id: 'own-1', choice: 'ask' },
      { service_id: 'own-2', choice: 'park' },
    ]);
    expect(screen.getByText('• 1 of your services will be parked from when clients can book your business on the Northside page, until you leave.')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Suggest them all to Host Business'));
    });
    expect(checked('Suggest Kids cut to Host Business')).toBe(true);
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Suggest them all to Host Business'));
    });
    expect(lastDraft()?.own).toEqual({ 'own-1': 'park', 'own-2': 'park' });
  });

  it('has no "all" box for a single service', async () => {
    await render(<Harness from={{ ...preview, own_services: [{ id: 'own-1', name: 'Hot towel' }] }} />);
    expect(screen.queryByLabelText('Suggest them all to Host Business')).toBeNull();
    expect(checked('Suggest Hot towel to Host Business')).toBe(true);
  });

  it('says when the business has nothing of its own', async () => {
    await render(<Harness from={{ ...preview, own_services: [] }} />);
    expect(screen.getByText('You have no services of your own to decide about.')).toBeTruthy();
  });
});

/**
 * Step 1 of every join (CQ-08, R2-02): joining links the venue with every venue in the collective at
 * full access both ways, and the links stay after it leaves. Before this step 1 said only "Your clients
 * and bookings stay yours", and the links were named only when something blocked the join.
 */
const readMore = (block: string) => fireEvent.press(screen.getByLabelText(`Read more: ${block}`));

/** Seven points, three warnings and the links were one long read on a phone (UX audit CO-12). */
describe('JoinMeansStep, three blocks', () => {
  it('shows a line for each, with the detail closed until it is asked for', async () => {
    await render(<JoinMeansStep preview={preview} host="Host Business" collective="Northside" />);
    for (const id of ['join-block-yours', 'join-block-changes', 'join-block-seen']) expect(screen.getByTestId(id)).toBeTruthy();
    expect(screen.queryByText(/^•/)).toBeNull();
    expect(screen.queryByTestId('join-links-disclosure')).toBeNull();

    await readMore('Yours stays yours');
    expect(screen.getByLabelText('Show less: Yours stays yours').props.accessibilityState.expanded).toBe(true);
    expect(screen.getAllByText(/^•/).length).toBeGreaterThan(2);
    await fireEvent.press(screen.getByLabelText('Show less: Yours stays yours'));
    expect(screen.queryByText(/^•/)).toBeNull();
  });

  it('keeps what needs doing in the open', async () => {
    await render(
      <JoinMeansStep
        preview={{ ...preview, warnings: { no_stripe_paid_services: 2, form_services: 1, forms_off: true } }}
        host="Host Business"
        collective="Northside"
      />,
    );
    expect(screen.getByText(/Stripe/)).toBeTruthy();
  });
});

describe('JoinMeansStep, who sets prices (CO-4)', () => {
  it('says members set their own, and names the services the host has locked', async () => {
    await render(
      <JoinMeansStep preview={{ ...preview, locked_services: ['Balayage', 'Gel polish'] }} host="Host Business" collective="Northside" />,
    );
    await readMore('Yours stays yours');
    expect(screen.getByText(/You can set your own prices and times for your calendars/)).toBeTruthy();
    expect(screen.getByText(/Host Business has locked the prices and times for Balayage and Gel polish\./)).toBeTruthy();
  });

  it('names none when none is locked, or an older server does not say', async () => {
    await render(<JoinMeansStep preview={preview} host="Host Business" collective="Northside" />);
    await readMore('Yours stays yours');
    expect(screen.queryByText(/has locked the prices and times for/)).toBeNull();
  });
});

describe('JoinMeansStep, what joining gives', () => {
  const withLinks: JoinPreview = {
    ...preview,
    links: [
      { venue_id: 'v-16', venue_name: 'Light 16', venue_slug: 'light-16', is_host: false, state: 'none', link_id: null },
      { venue_id: 'v-host', venue_name: 'Host Business', venue_slug: 'host', is_host: true, state: 'full', link_id: 'l0' },
    ],
  };

  it('names every business, host first, what their teams can do, and that the links last', async () => {
    await render(<JoinMeansStep preview={withLinks} host="Host Business" collective="Northside" />);
    await readMore('What they can see');
    await readMore('Yours stays yours');
    expect(screen.getByText('Your links with the businesses in it')).toBeTruthy();
    const names = screen.getAllByText(/^(Host Business|Light 16)$/).map((n) => n.props.children);
    expect(names).toEqual(['Host Business', 'Light 16']);
    expect(screen.getByText('Already linked at full access')).toBeTruthy();
    expect(screen.getByText('Linked when you join')).toBeTruthy();
    expect(screen.getByText('• see your bookings, with client names, emails and phone numbers')).toBeTruthy();
    expect(screen.getByText('• make, move and cancel bookings in your calendars')).toBeTruthy();
    expect(screen.getByText('Your team can do the same at each of theirs.')).toBeTruthy();
    expect(screen.getByText(/^These links stay if you leave Northside, or if it ends/)).toBeTruthy();
    expect(screen.getByText(/Through your links, the other businesses can see and manage them too\.$/)).toBeTruthy();
  });

  it('still says what joining gives when every link is already in place, and on an older server', async () => {
    await render(<JoinMeansStep preview={{ ...preview, links: undefined }} host="Host Business" collective="Northside" />);
    await readMore('What they can see');
    expect(screen.getByText('Your links with the businesses in it')).toBeTruthy();
    expect(screen.getByText(/^These links stay if you leave Northside/)).toBeTruthy();
  });
});
