/**
 * AUTH-7 (web 3d70378c): only an admin can add, change or remove class packs, courses and
 * memberships; the routes refuse everyone else. The screen shows the rest of the team the
 * products without those buttons, and the web's sentence saying why.
 *
 * jest hoists mock factories above imports, so factory-closed vars are `mock*`.
 */
import { render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('@/components/ui/Sheet', () => ({ Sheet: () => null }));
jest.mock('@/components/classes/ClassProductEditors', () => ({
  CreditEditorSheet: () => null,
  CourseEditorSheet: () => null,
  MembershipEditorSheet: () => null,
}));
jest.mock('@/components/classes/CourseEnrollmentsSheet', () => ({ CourseEnrollmentsSheet: () => null }));

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

let mockRole = 'staff';
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: { current_user_role: mockRole } }),
}));

const mockList = (data: unknown) => ({
  data,
  isLoading: false,
  isError: false,
  isRefetching: false,
  error: null,
  refetch: jest.fn(),
});
const mockMutation = () => ({ mutate: jest.fn(), isPending: false });
jest.mock('@/lib/queries/useClassProducts', () => ({
  useClassCommerceEnabled: () => true,
  useClassCreditProducts: () =>
    mockList([
      {
        id: 'p1',
        name: 'Ten class pass',
        description: null,
        credits_count: 10,
        price_pence: 9000,
        validity_days: null,
        eligible_class_type_ids: null,
        active: true,
      },
    ]),
  useClassCourseProducts: () => mockList([]),
  useClassMembershipProducts: () => mockList([]),
  useClassCommerceReports: () => mockList(null),
  useUpdateCreditProduct: () => mockMutation(),
  useDeleteCreditProduct: () => mockMutation(),
  useUpdateCourseProduct: () => mockMutation(),
  useDeleteCourseProduct: () => mockMutation(),
  useUpdateMembershipProduct: () => mockMutation(),
  useDeleteMembershipProduct: () => mockMutation(),
}));
jest.mock('@/lib/queries/useClassesManage', () => ({
  useManagedClasses: () => mockList({ class_types: [], instances: [] }),
}));

import ClassProductsScreen from '@/app/(app)/manage/class-products';

describe('Class products screen (AUTH-7)', () => {
  it('shows an admin the New, Edit, Archive and Delete buttons', async () => {
    mockRole = 'admin';
    await render(<ClassProductsScreen />);
    expect(screen.getByText('Ten class pass')).toBeTruthy();
    expect(screen.getByText('New credit pack')).toBeTruthy();
    expect(screen.getByText('Edit')).toBeTruthy();
    expect(screen.getByText('Archive')).toBeTruthy();
    expect(screen.getByText('Delete')).toBeTruthy();
  });

  it('shows a team member the products and a note, without buttons that change them', async () => {
    mockRole = 'staff';
    await render(<ClassProductsScreen />);
    expect(screen.getByText('Ten class pass')).toBeTruthy();
    expect(screen.queryByText('New credit pack')).toBeNull();
    expect(screen.queryByText('Edit')).toBeNull();
    expect(screen.queryByText('Archive')).toBeNull();
    expect(screen.queryByText('Delete')).toBeNull();
    expect(
      screen.getByText(
        'Only an admin can add or change class packs, courses and memberships. You can still see them here.',
      ),
    ).toBeTruthy();
  });
});
