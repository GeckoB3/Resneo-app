/**
 * Validate step (web `ValidateStepClient`): arriving starts the background check and follows
 * it; the summary, the plan and the issues show once it is done; existing-client matches must be
 * decided (one at a time or all) before Review and approve opens; the date format question
 * re-checks; approving records the approval and opens the Import step; a run import is shown,
 * not checked again.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: jest.fn() }),
  useLocalSearchParams: () => ({ sessionId: 's1' }),
}));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({
    venue: { current_user_role: 'admin', currency: 'GBP' },
    isLoading: false,
    terminology: { client: 'Client', booking: 'Appointment', staff: 'Staff' },
  }),
}));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }) }));
jest.mock('@/lib/share/share-text-file', () => ({ shareTextFile: jest.fn(async () => ({ ok: true })) }));
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});

let mockTreatment: { treatment_records_enabled: boolean } = { treatment_records_enabled: false };
jest.mock('@/lib/queries/useTreatmentRecords', () => ({
  useTreatmentRecordsSwitchState: () => ({ isLoading: false, data: mockTreatment, refetch: jest.fn() }),
  useSwitchTreatmentRecords: () => ({ mutate: jest.fn(), isPending: false }),
}));

const mockApi = {
  getSession: jest.fn(),
  startValidation: jest.fn(),
  validationJob: jest.fn(),
  issueOverview: jest.fn(),
  issueRows: jest.fn(),
  plan: jest.fn(),
  decideIssue: jest.fn(),
  decideIssueType: jest.fn(),
  patchSettings: jest.fn(),
  approve: jest.fn(),
  getRow: jest.fn(),
  reportCsv: jest.fn(),
  existingClients: jest.fn(),
  saveExistingClient: jest.fn(),
};
jest.mock('@/lib/import/api', () => {
  const actual = jest.requireActual('@/lib/import/api');
  return { ...actual, useImportApi: () => mockApi };
});

import { ApiError } from '@/lib/api/client';
import ValidateStepScreen from '@/app/(app)/import/[sessionId]/validate';

const SUMMARY: Record<string, number> = { total_data_rows: 50, rows_ready: 48, rows_with_blocking_errors: 2, rows_with_existing_client_warning: 1, warning_issue_count: 2, error_issue_count: 2 };
let mockStatus = 'mapping';
let mockJob: string | null = null;
let mockIssues: Record<string, unknown>[] = [];
let mockMappings: Record<string, unknown>[] = [];

async function press(el: Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(el);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStatus = 'mapping';
  mockJob = null;
  mockMappings = [];
  mockTreatment = { treatment_records_enabled: false };
  mockIssues = [
    { id: 'i1', file_id: 'f1', row_number: 4, severity: 'warning', issue_type: 'existing_client', message: 'Matches Ann Lee', user_decision: null },
    { id: 'i2', file_id: 'f1', row_number: 7, severity: 'warning', issue_type: 'date_format_ambiguous', message: '03/04/2025 could be either', user_decision: null },
  ];
  mockApi.getSession.mockImplementation(async () => ({
    session: {
      id: 's1',
      status: mockStatus,
      has_booking_file: true,
      validation_job_status: mockJob,
      session_settings: mockJob === 'complete' ? { validation_summary: SUMMARY } : {},
    },
    files: [{ id: 'f1', filename: 'bookings.csv', file_type: 'bookings' }],
    mappings: mockMappings,
    booking_references: [],
  }));
  mockApi.issueOverview.mockImplementation(async () => {
    const of = (type: string) => mockIssues.filter((i) => i.issue_type === type);
    const groups = ['date_format_ambiguous', 'email_invalid']
      .filter((type) => of(type).length > 0)
      .map((type) => ({
        type,
        label: type === 'email_invalid' ? 'Email addresses that look wrong' : 'Dates that could be read two ways',
        count: of(type).length,
        undecided: 0,
        decisions: type === 'email_invalid' ? ['import_anyway', 'skip'] : [],
        leaves_out: type === 'email_invalid',
      }));
    return {
      groups,
      existing_clients: of('existing_client').length > 0,
      existing_undecided: of('existing_client').filter((i) => !i.user_decision).length,
      invalid_emails: of('email_invalid').filter((i) => !i.user_decision).length,
      ambiguous_dates: of('date_format_ambiguous').length > 0,
      setup_missing: false,
    };
  });
  mockApi.issueRows.mockImplementation(async (_s: string, type: string, offset: number, limit: number) => {
    const own = mockIssues.filter((i) => i.issue_type === type);
    return {
      total: own.length,
      rows: own.slice(offset, offset + limit).map((i) => ({
        ...i,
        filename: 'bookings.csv',
        sheet_row: Number(i.row_number) + 1,
        decisions: type === 'email_invalid' ? ['import_anyway', 'skip'] : [],
      })),
    };
  });
  mockApi.startValidation.mockImplementation(async () => {
    mockJob = 'running';
    return { ok: true, jobId: 'j1' };
  });
  mockApi.validationJob.mockImplementation(async () => {
    mockJob = 'complete';
    mockStatus = 'ready';
    return { validation_job_status: 'complete', validation_rows_processed: 50, validation_rows_total: 50, percent: 100, status: 'ready', validation_job_id: 'j1', validation_job_error: null };
  });
  mockApi.plan.mockResolvedValue({ headline: 'Bringing in 48 bookings', narrative: 'Most rows are ready.' });
  mockApi.decideIssue.mockImplementation(async (_s: string, id: string, d: string) => {
    mockIssues = mockIssues.map((i) => (i.id === id ? { ...i, user_decision: d } : i));
    return { ok: true };
  });
  mockApi.approve.mockResolvedValue({ ok: true, started: true });
  mockApi.patchSettings.mockResolvedValue({});
  mockApi.existingClients.mockImplementation(async () => {
    const own = mockIssues.filter((i) => i.issue_type === 'existing_client');
    return {
      total: own.length,
      undecided: own.filter((i) => !i.user_decision).length,
      rows: own.slice(0, 1).map((i) => ({
        file_id: 'f1',
        filename: 'clients.csv',
        row_number: i.row_number,
        sheet_row: Number(i.row_number) + 1,
        file_name: 'Ann Lee',
        matched_name: 'Ann Lee',
        via: 'email',
        decision: i.user_decision ?? null,
        accept: [],
        fields: [
          { key: 'name', label: 'Name', file: 'Ann Lee', resneo: 'Ann Lee', state: 'same', acceptable: false },
          { key: 'phone', label: 'Mobile', file: '07400 999999', resneo: '07400 123404', state: 'differs', acceptable: true },
        ],
      })),
    };
  });
  mockApi.saveExistingClient.mockImplementation(async (_s: string, body: { row_number: number; decision?: string }) => {
    if (body.decision) {
      mockIssues = mockIssues.map((i) => (i.issue_type === 'existing_client' && i.row_number === body.row_number ? { ...i, user_decision: body.decision } : i));
    }
    return { ok: true };
  });
});

describe('Validate step', () => {
  it('starts the check on arrival and shows the result and the plan', async () => {
    await render(<ValidateStepScreen />);
    expect(mockApi.startValidation).toHaveBeenCalledWith('s1');
    expect(mockApi.validationJob).toHaveBeenCalled();
    expect(screen.getByText('Check your files')).toBeTruthy();
    expect(screen.getByText(/48 of 50 rows ready to import/)).toBeTruthy();
    expect(screen.getByText('Bringing in 48 bookings')).toBeTruthy();
    // Choices first; the rest is listed for information.
    expect(screen.getByText('Your choices')).toBeTruthy();
    expect(screen.getByText('1 client is already in ResNeo')).toBeTruthy();
    expect(screen.getByText('For your information')).toBeTruthy();
    // A kind's rows are read when it is opened, named by the row in the owner's spreadsheet.
    expect(mockApi.issueRows).not.toHaveBeenCalled();
    await press(screen.getByLabelText(/Dates that could be read two ways: 1/));
    expect(mockApi.issueRows).toHaveBeenCalledWith('s1', 'date_format_ambiguous', 0, 25);
    expect(screen.getByText('Row 8, bookings.csv: 03/04/2025 could be either')).toBeTruthy();
  });

  it('holds approval until existing clients are decided, then approves and opens Import', async () => {
    await render(<ValidateStepScreen />);
    expect(screen.getByText(/1 row needs a choice about clients already in ResNeo/)).toBeTruthy();
    await press(screen.getByText('Review and approve'));
    expect(screen.queryByText('Approve and start the import')).toBeNull();

    // The file beside the client, with the file's differing phone offered.
    expect(screen.getByText('ResNeo: 07400 123404')).toBeTruthy();
    expect(screen.getByText("Use file's")).toBeTruthy();
    await press(screen.getByText('Update this client'));
    expect(mockApi.saveExistingClient).toHaveBeenCalledWith('s1', { file_id: 'f1', row_number: 4, decision: 'update_existing' });
    await press(screen.getByText('Review and approve'));
    expect(screen.getByText(/This creates real clients and bookings in your business/)).toBeTruthy();
    await press(screen.getByText('Approve and start the import'));
    expect(mockApi.approve).toHaveBeenCalledWith('s1');
    expect(mockPush).toHaveBeenCalledWith('/import/s1/importing');
  });

  it('shows why approval failed, in the server words', async () => {
    mockIssues = [];
    mockApi.approve.mockRejectedValue(
      new ApiError('Booking references are not resolved', 400, {
        error: 'Booking references are not resolved',
        message: 'Some services or staff in your file are not matched yet.',
        code: 'REFERENCES_UNRESOLVED',
      }),
    );
    await render(<ValidateStepScreen />);
    await press(screen.getByText('Review and approve'));
    await press(screen.getByText('Approve and start the import'));
    expect(screen.getByText('Some services or staff in your file are not matched yet.')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('asks how to read dates, without naming a country, and checks again', async () => {
    await render(<ValidateStepScreen />);
    expect(screen.queryByText(/UK|US/)).toBeNull();
    await press(screen.getByText('Day first (DD/MM/YYYY)'));
    await press(screen.getByText('Use this and check again'));
    expect(mockApi.startValidation).toHaveBeenLastCalledWith('s1', { ambiguous_date_format: 'dd/MM/yyyy' });
  });

  it('decides a row in place, and asks once about appointments that changed in the old system', async () => {
    mockIssues = [{ id: 'e1', file_id: 'f1', row_number: 2, severity: 'error', issue_type: 'email_invalid', message: 'Not valid.', user_decision: null }];
    mockApi.decideIssue.mockResolvedValue({ ok: true });
    SUMMARY.changed_in_old_system_rows = 3;
    await render(<ValidateStepScreen />);
    await press(screen.getByLabelText(/Email addresses that look wrong: 1/));
    await press(screen.getByText('Leave this row out'));
    expect(mockApi.decideIssue).toHaveBeenCalledWith('s1', 'e1', 'skip');
    expect(screen.getByText('3 appointments have changed in your old system')).toBeTruthy();
    await press(screen.getByText('Leave them as they are in ResNeo'));
    expect(mockApi.patchSettings).toHaveBeenCalledWith('s1', { changed_appointments: 'leave' });
    delete SUMMARY.changed_in_old_system_rows;
  });

  it('saves the reminders choice for imported bookings', async () => {
    await render(<ValidateStepScreen />);
    await press(screen.getByLabelText('Send upcoming reminders for imported bookings'));
    expect(mockApi.patchSettings).toHaveBeenCalledWith('s1', { send_import_reminders: true });
  });

  it('shows a finished import without checking it again', async () => {
    mockStatus = 'complete';
    mockJob = 'complete';
    await render(<ValidateStepScreen />);
    expect(mockApi.startValidation).not.toHaveBeenCalled();
    expect(screen.getByText('This import has finished')).toBeTruthy();
    await press(screen.getByText('See the result'));
    expect(mockReplace).toHaveBeenCalledWith('/import/s1/importing');
  });

  it('says where colour notes will go, with the switch when treatment records are off', async () => {
    mockStatus = 'ready';
    mockJob = 'complete';
    mockMappings = [{ file_id: 'f1', target_field: 'colour_notes', action: 'map' }];
    await render(<ValidateStepScreen />);
    expect(screen.getByText(/only be kept on each booking as staff notes/)).toBeTruthy();
    await press(screen.getByText('Switch on treatment records'));
    expect(screen.getByText('Cancel')).toBeTruthy();
  });
});
