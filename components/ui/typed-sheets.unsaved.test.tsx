/**
 * Sheets with typed content (UX audit RE-9, AS-3): opening one to look closes it at once, and
 * changing something asks first. A sample of the sheets run for real, then every one of them is
 * held to the shared guard, so a new way to close (a bare `onClose`) cannot creep back.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const { readFileSync } = require('fs') as { readFileSync: (file: string, encoding: string) => string };

type SheetProps = {
  visible: boolean;
  children: ReactNode;
  onClose: () => void;
  discardPrompt?: { visible: boolean; title?: string; onKeep: () => void; onDiscard: () => void };
};
let mockSheet: SheetProps | null = null;
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: (props: SheetProps) => {
      if (!props.visible) return null;
      mockSheet = props;
      return React.createElement(View, null, props.children);
    },
  };
});
jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }),
}));
const mockIdle = () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false });
jest.mock('@/lib/queries/useClassProducts', () => {
  const actual = jest.requireActual('@/lib/queries/useClassProducts');
  return {
    ...actual,
    ...Object.fromEntries(
      Object.keys(actual)
        .filter((k) => /^use(Create|Update)/.test(k))
        .map((k) => [k, () => mockIdle()]),
    ),
  };
});
jest.mock('@/lib/queries/useTeamMutations', () => ({ useInviteStaff: () => mockIdle() }));
jest.mock('@/lib/queries/useCreateGuest', () => ({ useCreateGuest: () => mockIdle() }));

import { CreditEditorSheet } from '@/components/classes/ClassProductEditors';
import { CreateContactSheet } from '@/components/clients/CreateContactSheet';
import { InviteStaffSheet } from '@/components/manage/InviteStaffSheet';

const credit = {
  id: 'p1',
  name: 'Ten classes',
  credits_count: 10,
  price_pence: 9000,
  active: true,
  eligible_class_type_ids: [],
} as unknown as Extract<Parameters<typeof CreditEditorSheet>[0]['target'], { mode: 'edit' }>['product'];

const onClose = jest.fn();
beforeEach(() => {
  mockSheet = null;
  onClose.mockReset();
});

const dismiss = () => act(async () => mockSheet!.onClose());

async function type(value: string, to: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByDisplayValue(value), to);
  });
}

describe('a form filled in when it opens', () => {
  const target = { mode: 'edit' as const, product: credit };

  it('closes at once when nothing was changed', async () => {
    await render(<CreditEditorSheet target={target} classTypes={[]} onClose={onClose} />);
    await dismiss();
    expect(mockSheet!.discardPrompt?.visible).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks once something was, and not again once it is put back', async () => {
    await render(<CreditEditorSheet target={target} classTypes={[]} onClose={onClose} />);
    await type('Ten classes', 'Twelve classes');
    await dismiss();
    expect(onClose).not.toHaveBeenCalled();
    expect(mockSheet!.discardPrompt?.visible).toBe(true);
    await act(async () => mockSheet!.discardPrompt!.onKeep());
    await type('Twelve classes', 'Ten classes');
    await dismiss();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('compares with what is open now, not with the one opened before', async () => {
    const view = await render(<CreditEditorSheet target={target} classTypes={[]} onClose={onClose} />);
    await type('Ten classes', 'Twelve classes');
    await view.rerender(<CreditEditorSheet target={null} classTypes={[]} onClose={onClose} />);
    await view.rerender(
      <CreditEditorSheet
        target={{ mode: 'edit', product: { ...credit, id: 'p2', name: 'Five classes' } }}
        classTypes={[]}
        onClose={onClose}
      />,
    );
    await dismiss();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

it('the staff invite asks in its own words', async () => {
  await render(<InviteStaffSheet visible onClose={onClose} practitioners={[]} />);
  await act(async () => {
    fireEvent.changeText(screen.getAllByDisplayValue('')[0]!, 'sam@example.com');
  });
  await dismiss();
  expect(onClose).not.toHaveBeenCalled();
  expect(mockSheet!.discardPrompt).toMatchObject({ visible: true, title: 'Discard this invite?' });
  await act(async () => mockSheet!.discardPrompt!.onDiscard());
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('a new client: Cancel asks too, and an empty form does not', async () => {
  await render(<CreateContactSheet visible onClose={onClose} onCreated={jest.fn()} />);
  await fireEvent.press(screen.getByText('Cancel'));
  expect(onClose).toHaveBeenCalledTimes(1);
  await act(async () => {
    fireEvent.changeText(screen.getAllByDisplayValue('')[0]!, 'Jo');
  });
  await fireEvent.press(screen.getByText('Cancel'));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(mockSheet!.discardPrompt?.visible).toBe(true);
});

describe('every sheet with a form uses the shared guard', () => {
  it.each([
    'components/bookingPage/TeamProfilesSheet.tsx',
    'components/bookings/BulkBookingMessageSheet.tsx',
    'components/calendar/BlockEditSheet.tsx',
    'components/classes/ClassProductEditors.tsx',
    'components/classes/ClassScheduleSheet.tsx',
    'components/classes/ClassTypeEditorSheet.tsx',
    'components/clients/CreateContactSheet.tsx',
    'components/clients/GuestEditSheet.tsx',
    'components/compliance/ComplianceCaptureSheet.tsx',
    'components/compliance/ComplianceTypeEditorSheet.tsx',
    'components/events/EventEditorSheet.tsx',
    'components/manage/AddonGroupEditorSheet.tsx',
    'components/manage/AvailabilityBlocksSection.tsx',
    'components/manage/FollowOnGroupEditorSheet.tsx',
    'components/manage/InviteStaffSheet.tsx',
    'components/manage/MyAccountSheet.tsx',
    'app/(app)/availability.tsx',
    'components/manage/StaffServiceOverrideSheet.tsx',
    'components/messaging/GuestMessageSheet.tsx',
    'components/resources/ResourceEditorSheet.tsx',
    'components/services/ServiceEditSheet.tsx',
    'components/treatment-records/ClientAlertsStrip.tsx',
    'components/waitlist/WaitlistJoinSheet.tsx',
  ])('%s', (file) => {
    const source = readFileSync(file, 'utf8');
    expect(source).toContain('useDiscardGuard(');
    // The sheet, and its Cancel button, close through the guard.
    expect(source).toMatch(/\{\.\.\.(sheetProps|guard\.sheetProps|\w+\.sheetProps)\}/);
    expect(source).not.toMatch(/onPress=\{onClose\}/);
  });
});
