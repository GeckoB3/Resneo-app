/**
 * The client form shared by the booking steps: adding the client you searched for (UX audit
 * AD-10), and a picked client as one line on the screen that creates the booking (AD-2).
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useState } from 'react';
import { TextInput } from 'react-native';

import {
  GuestDetailsForm,
  type GuestDetails,
  type GuestDetailsFormProps,
  type GuestFormHandle,
} from '@/components/booking-wizard/GuestDetailsForm';

let mockGuests: Record<string, unknown>[] = [];
jest.mock('@/lib/queries/useGuests', () => ({
  useGuests: ({ search }: { search?: string }) => ({ data: { guests: search ? mockGuests : [] }, isFetching: false }),
}));
jest.mock('@/lib/queries/useClientBlock', () => ({ useClientBlock: () => ({ data: undefined }) }));

const EMPTY: GuestDetails = { first_name: '', last_name: '', phone: '', email: '' };
let latest: GuestDetails = EMPTY;
const form = createRef<GuestFormHandle>();

function Harness({ start = EMPTY, ...props }: { start?: GuestDetails } & Partial<GuestDetailsFormProps>) {
  const [value, setValue] = useState(start);
  return (
    <GuestDetailsForm
      {...props}
      ref={form}
      value={value}
      onChange={(next) => {
        latest = next;
        setValue(next);
      }}
    />
  );
}

async function search(text: string) {
  await fireEvent.changeText(screen.getByPlaceholderText('Search name or phone'), text);
  await act(async () => {
    jest.advanceTimersByTime(400);
  });
}

beforeEach(() => {
  mockGuests = [];
  latest = EMPTY;
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('adding the client you searched for', () => {
  it('fills the name from the search and moves on to the next empty field', async () => {
    const focused: string[] = [];
    jest.spyOn(TextInput.prototype as unknown as { focus: () => void }, 'focus').mockImplementation(function (this: {
      props: { placeholder?: string };
    }) {
      focused.push(this.props.placeholder ?? '');
    });
    await render(<Harness />);
    await search('sarah jones');
    await fireEvent.press(screen.getByText('Add “Sarah Jones” as a new client'));
    expect(latest).toMatchObject({ first_name: 'Sarah', last_name: 'Jones' });
    expect(screen.getByDisplayValue('Sarah')).toBeTruthy();
    // The search is finished with, so its offer goes.
    expect(screen.queryByTestId('add-new-client')).toBeNull();
    expect(focused).toEqual(['client@example.com']);
  });

  it('carries a number to the phone, not the name', async () => {
    await render(<Harness />);
    await search('07725 123456');
    await fireEvent.press(screen.getByText('Add a new client with 07725 123456'));
    expect(latest).toMatchObject({ first_name: '', phone: '+447725123456' });
  });

  it('offers it under the matches too, and leaves the picked client behind', async () => {
    mockGuests = [{ id: 'g-1', first_name: 'Sarah', last_name: 'Jonas', phone: null, email: null, visit_count: 2 }];
    await render(<Harness start={{ ...EMPTY, first_name: 'Bo', phone: '+447725000111', guest_id: 'g-9' }} />);
    await search('Sarah Jones');
    expect(screen.getByText('Sarah Jonas')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('add-new-client'));
    expect(latest).toEqual({ first_name: 'Sarah', last_name: 'Jones', phone: '', email: '', guest_id: undefined });
  });
});

describe('a name typed in the search and never chosen', () => {
  const message = 'Choose a client from the list, add them as a new client, or clear this box.';
  const validate = async () => {
    let ok = true;
    await act(async () => {
      ok = form.current!.validate();
    });
    return ok;
  };

  it('stops the booking being made with nobody on it, until it is cleared', async () => {
    await render(<Harness />);
    await search('Sarah Jones');
    expect(await validate()).toBe(false);
    expect(screen.getByText(message)).toBeTruthy();
    await search('');
    expect(screen.queryByText(message)).toBeNull();
    expect(await validate()).toBe(true);
  });

  it('is no matter once there is a client, or nothing was typed', async () => {
    await render(<Harness start={{ ...EMPTY, first_name: 'Bo' }} />);
    expect(await validate()).toBe(true);
    await search('Sarah');
    expect(await validate()).toBe(true);
  });
});

describe('a picked client on the screen that creates the booking', () => {
  const ana: GuestDetails = { first_name: 'Ana', last_name: 'Lopez', phone: '+447725123456', email: 'ana@x.com', guest_id: 'g-1' };

  it('shows them in one line, and Change starts again', async () => {
    await render(<Harness start={ana} collapsePicked />);
    expect(screen.getByText('Ana Lopez')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Surname')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Change client'));
    expect(latest).toMatchObject({ first_name: '', phone: '', guest_id: undefined });
    expect(screen.getByPlaceholderText('Search name or phone')).toBeTruthy();
  });

  it('takes a client with no surname, as the booking does', async () => {
    await render(<Harness start={{ ...ana, last_name: '' }} collapsePicked />);
    let ok = false;
    await act(async () => {
      ok = form.current!.validate();
    });
    expect(ok).toBe(true);
  });

  it('opens their details to put a wrong email right', async () => {
    await render(<Harness start={{ ...ana, email: 'ana@' }} collapsePicked />);
    let ok = true;
    await act(async () => {
      ok = form.current!.validate();
    });
    expect(ok).toBe(false);
    expect(screen.getByDisplayValue('ana@')).toBeTruthy();
  });
});
