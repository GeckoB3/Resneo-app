import { render, screen } from '@testing-library/react-native';

import { AddonsStep } from '@/components/booking-wizard/AddonsStep';
import type { AppointmentCatalogAddonGroup } from '@/types/appointment-catalog';

const groups = [
  {
    group: {
      id: 'g1',
      name: 'Finishing touches',
      prompt_to_client: 'Would you like a finishing touch?',
      description: null,
      selection_type: 'multi',
      min_select: 0,
      max_select: null,
      sort_order: 0,
    },
    addons: [
      {
        id: 'a1',
        name: 'Deep condition',
        additional_price_pence: 1000,
        additional_duration_minutes: 10,
      },
    ],
    link_sort_order: 0,
  },
] as unknown as AppointmentCatalogAddonGroup[];

describe('AddonsStep', () => {
  it('names the service the extras belong to, so a visit of several services is clear', async () => {
    await render(
      <AddonsStep
        serviceName="Cut and Finish"
        groups={groups}
        value={[]}
        onChange={jest.fn()}
        onContinue={jest.fn()}
      />,
    );
    expect(screen.getByText('Add-ons')).toBeTruthy();
    expect(screen.getByText('Cut and Finish')).toBeTruthy();
    expect(screen.getByText('Finishing touches')).toBeTruthy();
    // The question written for clients is not shown to staff.
    expect(screen.queryByText('Would you like a finishing touch?')).toBeNull();
  });

  it('shows just the heading when no service name is given', async () => {
    await render(<AddonsStep groups={groups} value={[]} onChange={jest.fn()} onContinue={jest.fn()} />);
    expect(screen.getByText('Add-ons')).toBeTruthy();
    expect(screen.queryByText('Cut and Finish')).toBeNull();
  });

  it('shows a group of one extra with its own name once, without "Optional" (13 Dec 2026)', async () => {
    const lone = [
      {
        ...groups[0]!,
        group: { ...groups[0]!.group, id: 'g2', name: 'Olaplex Treatment' },
        addons: [{ id: 'a2', name: 'Olaplex Treatment', additional_price_pence: 2000, additional_duration_minutes: 10 }],
      },
      groups[0]!,
    ] as unknown as AppointmentCatalogAddonGroup[];
    await render(<AddonsStep groups={lone} value={[]} onChange={jest.fn()} onContinue={jest.fn()} />);
    expect(screen.getAllByText('Olaplex Treatment')).toHaveLength(1);
    // The named group of its own keeps its heading and hint.
    expect(screen.getByText('Finishing touches')).toBeTruthy();
    expect(screen.getAllByText('Optional')).toHaveLength(1);
  });
});
