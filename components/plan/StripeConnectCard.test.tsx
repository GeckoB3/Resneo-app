/**
 * The Stripe card on Getting paid by clients and Plan & payments (UX audit MO-7, MO-9): three plain
 * states instead of "Complete identity verification" for anyone Stripe is only checking, a warning
 * while money is held, Stripe's own fee, and who may do what.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { StripeConnectCard } from '@/components/plan/StripeConnectCard';
import { stripeCardStatus } from '@/lib/payments/stripe-connect-copy';
import type { StripeConnectStatus } from '@/lib/queries/useBillingStatus';

const READY: StripeConnectStatus = {
  connected: true,
  state: 'ready',
  charges_enabled: true,
  details_submitted: true,
  payouts_enabled: true,
  needs_by: null,
  stopped: false,
};
const of = (over: Partial<StripeConnectStatus> = {}) => stripeCardStatus({ ...READY, ...over });
const base = { connecting: false, onConnect: jest.fn(), accountId: 'acct_123' };

describe('where Stripe is up to', () => {
  it('ready: cards and payouts, with the Stripe dashboard', async () => {
    const onOpenDashboard = jest.fn();
    await render(<StripeConnectCard {...base} isAdmin status={of()} onOpenDashboard={onOpenDashboard} />);
    expect(screen.getByText("You're ready to take cards and get paid")).toBeTruthy();
    expect(screen.queryByTestId('stripe-payouts-held')).toBeNull();
    await fireEvent.press(screen.getByText('Open Stripe dashboard'));
    expect(onOpenDashboard).toHaveBeenCalledTimes(1);
  });

  it('ready, but payouts are held: says so', async () => {
    await render(<StripeConnectCard {...base} isAdmin status={of({ payouts_enabled: false })} />);
    expect(screen.getByText("You're ready to take cards")).toBeTruthy();
    expect(screen.getByText('Stripe is not sending money to your bank yet')).toBeTruthy();
  });

  it('checking: nothing to do, and no button to do it with', async () => {
    await render(<StripeConnectCard {...base} isAdmin status={of({ state: 'checking', charges_enabled: false })} />);
    expect(screen.getByText('Stripe is checking your details')).toBeTruthy();
    expect(screen.getByText(/^Nothing for you to do\./)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/identity/i)).toBeNull();
  });

  it('needs something: by when, and the way back into Stripe', async () => {
    const onConnect = jest.fn();
    await render(
      <StripeConnectCard
        {...base}
        onConnect={onConnect}
        isAdmin
        status={of({ state: 'needs_details', needs_by: '2027-01-12T12:00:00.000Z' })}
      />,
    );
    expect(screen.getByText('Stripe needs something from you')).toBeTruthy();
    expect(screen.getByText(/a few more details by 12 January, so your payments don't stop\./)).toBeTruthy();
    await fireEvent.press(screen.getByText('Carry on with Stripe'));
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it('stopped: no point sending more details, so the dashboard instead', async () => {
    await render(
      <StripeConnectCard
        {...base}
        isAdmin
        status={of({ state: 'needs_details', stopped: true, charges_enabled: false })}
        onOpenDashboard={jest.fn()}
      />,
    );
    expect(screen.getByText('Stripe has stopped this account')).toBeTruthy();
    expect(screen.queryByText('Carry on with Stripe')).toBeNull();
    expect(screen.getByText('Open Stripe dashboard')).toBeTruthy();
  });

  it('not connected', async () => {
    await render(<StripeConnectCard {...base} isAdmin status={null} />);
    expect(screen.getByText('Connect Stripe')).toBeTruthy();
    expect(screen.queryByText(/Account:/)).toBeNull();
  });
});

describe('an older server, which sends only the two flags', () => {
  const old = (charges_enabled: boolean, details_submitted: boolean) =>
    stripeCardStatus({ connected: true, charges_enabled, details_submitted });

  it('details sent, no charges: neither "verify your identity" nor "nothing to do"', async () => {
    await render(<StripeConnectCard {...base} isAdmin status={old(false, true)} />);
    expect(screen.getByText('Stripe is checking your details')).toBeTruthy();
    expect(screen.queryByText(/Nothing for you to do/)).toBeNull();
    expect(screen.queryByText(/identity/i)).toBeNull();
    expect(screen.getByText('Carry on with Stripe')).toBeTruthy();
  });

  it('never claims payouts are on, or held, when it was not told', async () => {
    await render(<StripeConnectCard {...base} isAdmin status={old(true, true)} />);
    expect(screen.getByText("You're ready to take cards")).toBeTruthy();
    expect(screen.queryByTestId('stripe-payouts-held')).toBeNull();
  });
});

it("says Stripe's own fee, with its prices a tap away (MO-9)", async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  await render(<StripeConnectCard {...base} isAdmin status={null} />);
  expect(screen.getByText(/Stripe charges a small fee on each card payment, and ResNeo takes nothing\./)).toBeTruthy();
  await fireEvent.press(screen.getByText("See Stripe's prices"));
  expect(openURL).toHaveBeenCalledWith('https://stripe.com/pricing');
});

it('shows a spinner while opening the dashboard, and a failure', async () => {
  await render(
    <StripeConnectCard
      {...base}
      isAdmin
      status={of()}
      onOpenDashboard={jest.fn()}
      openingDashboard
      dashboardErrorText="Could not open the Stripe dashboard."
    />,
  );
  expect(screen.getByRole('button', { busy: true })).toBeTruthy();
  expect(screen.getByText('Could not open the Stripe dashboard.')).toBeTruthy();
});

describe('for a team member (read only)', () => {
  it('shows an active account and its id, with nothing to do', async () => {
    await render(<StripeConnectCard {...base} isAdmin={false} status={of()} onOpenDashboard={jest.fn()} />);
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('Account: acct_123')).toBeTruthy();
    expect(screen.queryByText(/Ask the owner/)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says who can finish it', async () => {
    await render(
      <StripeConnectCard {...base} isAdmin={false} status={of({ state: 'needs_details', charges_enabled: false })} />,
    );
    expect(screen.getByText('Ask the owner to carry on with Stripe.')).toBeTruthy();
    expect(screen.queryByText('Carry on with Stripe')).toBeNull();
    await render(<StripeConnectCard {...base} isAdmin={false} status={null} accountId={null} />);
    expect(screen.getByText('Ask the owner to connect Stripe.')).toBeTruthy();
  });

  it('says it in the roles words to an admin without "Billing, payouts and admins"', async () => {
    const note = 'Only the owner, or an admin they allow, can do this.';
    await render(
      <StripeConnectCard {...base} isAdmin={false} restrictedNote={note} status={of({ state: 'needs_details' })} />,
    );
    expect(screen.getByText(note)).toBeTruthy();
    expect(screen.queryByText(/Ask the owner/)).toBeNull();
  });
});

describe('while the status is not known', () => {
  it('does not guess a step while it loads', async () => {
    await render(<StripeConnectCard {...base} isAdmin status={null} loading />);
    expect(screen.getByText('Checking your Stripe status…')).toBeTruthy();
    expect(screen.queryByText('Not connected')).toBeNull();
  });

  it('shows a failed read with Retry', async () => {
    const onRetry = jest.fn();
    await render(
      <StripeConnectCard {...base} isAdmin status={null} statusError="Failed to check Stripe status" onRetry={onRetry} />,
    );
    await fireEvent.press(screen.getByText('Retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
