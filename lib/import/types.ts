/**
 * Wire shapes of the data import routes (`/api/import/sessions/**` on the web), as the
 * dashboard's import steps read them. Every field the app does not need is left out; the
 * server sends more.
 */
import type { StepRef, StepService } from '@/lib/import/services-step-copy';

export type ImportFileType = 'clients' | 'bookings' | 'staff' | 'unknown';

export type SplitConfig = { separator?: string; parts?: { field: string }[] } | null;

export interface ImportFile {
  id: string;
  filename: string;
  file_type: string;
  row_count: number | null;
  column_count: number | null;
  headers: string[] | null;
  sample_rows: Record<string, string>[] | null;
  reshape_status?: string | null;
  reshaped?: boolean | null;
  reshape_notes?: string[] | null;
}

export interface MappingRow {
  id?: string;
  file_id: string;
  source_column: string;
  target_field: string | null;
  action: string;
  custom_field_name?: string | null;
  custom_field_type?: string | null;
  split_config?: SplitConfig;
  value_map?: Record<string, string> | null;
  ai_suggested?: boolean;
  ai_confidence?: string | null;
  ai_reasoning?: string | null;
  user_overridden?: boolean;
}

/** A name in the file, and what was decided or suggested for it. */
export interface BookingReference extends StepRef {
  created_entity_id?: string | null;
}

export interface ValidationSummary {
  total_data_rows?: number;
  rows_with_blocking_errors?: number;
  rows_ready?: number;
  rows_with_existing_client_warning?: number;
  error_issue_count?: number;
  warning_issue_count?: number;
  staff_files_skipped?: number;
  booking_defaults_blocked?: boolean;
  repeated_booking_rows?: number;
  overlapping_appointments?: number;
  /** Past rows with no outcome, imported as the owner chooses (web review B7, E3). */
  past_not_started_rows?: number;
  /** Clients the old system banned or archived (web plan section 15). */
  banned_clients?: number;
  archived_clients?: number;
  /** Booking rows of names skipped on the Services and staff step. */
  rows_left_out_by_choice?: number;
  /** Appointments ResNeo already has, and ones the old system has changed since (web review B6). */
  already_in_resneo_rows?: number;
  changed_in_old_system_rows?: number;
}

export interface SessionRecord {
  id: string;
  status: string;
  has_booking_file?: boolean | null;
  references_resolved?: boolean | null;
  ai_mapping_used?: boolean | null;
  validation_job_id?: string | null;
  validation_job_status?: string | null;
  validation_job_error?: string | null;
  session_settings?: (Record<string, unknown> & {
    ai_instructions?: string | null;
    validation_summary?: ValidationSummary;
    send_import_reminders?: boolean;
    past_not_started_outcome?: string;
    changed_appointments?: string;
    banned_clients?: string;
    archived_clients?: string;
    ambiguous_date_format?: 'dd/MM/yyyy' | 'MM/dd/yyyy' | null;
  }) | null;
}

/** `GET /api/import/sessions/[id]`. */
export interface SessionDetail {
  session: SessionRecord;
  files: ImportFile[];
  mappings: MappingRow[];
  /** By mapping id: a status column's values and how each is read (web `value-map-rows.ts`). */
  value_rows?: Record<string, { from: string; to: string }[]>;
  booking_references: BookingReference[];
  /** By file id: the same file in an earlier import of this business (web `repeat-upload.ts`). */
  earlier_uploads?: Record<string, EarlierUpload>;
}

export interface EarlierUpload {
  session_id: string;
  uploaded_at: string;
  /** When that import finished, if it did and has not been undone. */
  imported_at: string | null;
}

export interface KindDetection {
  file_id: string;
  filename: string;
  detected_kind: string;
  confidence: string;
  applied: boolean;
  reason: string;
}

export interface UploadResult {
  files?: ImportFile[];
  warnings?: string[];
  kind_detections?: KindDetection[];
}

export interface ReshapePreview {
  original?: string[][];
  headers: string[];
  rows: string[][];
  total_rows: number;
}

/** What a check found, by kind (web `issue-groups.ts`). Labels carry `{client}` and `{clients}`. */
export interface IssueGroup {
  type: string;
  label: string;
  count: number;
  undecided: number;
  decisions: ('skip' | 'import_anyway')[];
  /** These rows are left out of the import. */
  leaves_out: boolean;
}

export interface IssueOverview {
  groups: IssueGroup[];
  existing_clients: boolean;
  existing_undecided: number;
  invalid_emails: number;
  ambiguous_dates: boolean;
  setup_missing: boolean;
}

export interface IssueRowShown {
  id: string;
  file_id: string;
  filename: string;
  row_number: number | null;
  /** The row in the owner's spreadsheet. */
  sheet_row: number | null;
  severity: string;
  message: string;
  user_decision: string | null;
  decisions: ('skip' | 'import_anyway')[];
}

export interface ReshapeResult {
  ok?: boolean;
  /** `pending`: a long report; call again to carry it on (`percent` done). */
  status?: string;
  percent?: number;
  message?: string;
  notes?: string[];
  preview?: ReshapePreview;
}

export interface ExtractResult {
  ok?: boolean;
  referencesResolved?: boolean;
  futureRowCount?: number;
  extractedReferenceCount?: number;
  insertedBookingRowCount?: number;
  staffReferenceCount?: number;
  bookingModel?: string;
  mode?: string;
}

export interface CatalogEntity {
  id: string;
  name: string;
}

export interface ReferenceCatalog {
  bookingModel: string;
  /** With each service's options and add-ons, which a name in the file may be. */
  serviceItems: StepService[];
  calendars: CatalogEntity[];
  eventSessions?: CatalogEntity[];
  classInstances?: CatalogEntity[];
  resourceCalendars?: CatalogEntity[];
}

// What the Check your services step shows (web `src/lib/import/services-check.ts`). The words on a
// card are the server's, so the web and the app say the same.

export interface CheckFlag {
  code: string;
  text: string;
  /** `action`: the service cannot be checked until it is settled. */
  tone: 'action' | 'warning' | 'info';
}

export interface CheckLine {
  label: string;
  value: string;
}

export interface ServiceCheckCardData {
  service_id: string;
  name: string;
  checked: boolean;
  /** Checked once, and changed in ResNeo since. */
  changed: boolean;
  can_check: boolean;
  fingerprint: string;
  setup: CheckLine[];
  file: CheckLine[];
  flags: CheckFlag[];
  names: { reference_id: string; name: string; count: number; option_id: string | null; addon_names: string[] }[];
  options: { id: string; name: string }[];
  /** Calendars the file books for it that do not offer it yet. Absent from an older server. */
  offer_on?: { calendar_ids: string[]; label: string } | null;
}

/** A name matched to an add-on, and its rows with no appointment to join. */
export interface AddonCheck {
  reference_id: string;
  name: string;
  addon_name: string;
  text: string;
  alone: number;
  /** Services its rows' appointments are for, which do not offer it yet. Absent from an older server. */
  offer?: { count: number; service_ids: string[]; label: string; note: string } | null;
  orphan_action: 'book' | 'leave_out' | null;
  orphan_service_id: string | null;
  needs_choice: boolean;
}

/** Rows that name no service, or nobody. */
export interface UnnamedCheck {
  reference_id: string;
  kind: 'service' | 'staff';
  count: number;
  text: string;
  resolved: boolean;
}

export interface ServicesCheck {
  /** False for a client-only import, and for classes, events and rooms. */
  applies: boolean;
  services: ServiceCheckCardData[];
  addons: AddonCheck[];
  unnamed: UnnamedCheck[];
  unmatched: number;
  checked: number;
  total: number;
  summary: string;
  ready: boolean;
}

export interface ReferenceDefault {
  reference_id: string;
  suggested_duration_minutes: number | null;
  suggested_price_pence: number | null;
  /** Who the file books for it, as it writes their names. Absent from an older server. */
  staff_names?: string[];
  sample_count: number;
  /** From the uploaded service list. Absent from an older server. */
  suggested_processing?: { start_minute: number; duration_minutes: number } | null;
  suggested_category?: string | null;
  /** The names its rows nearly always come after: it is an add-on of those. */
  addon_of?: string[] | null;
}

/** A service on the uploaded list that no appointment names. */
export interface ListedOnly {
  name: string;
  minutes: number | null;
  development: number;
  price_pence: number | null;
  category: string | null;
}

export interface BulkCreateResult {
  ok?: boolean;
  created?: number;
  errors?: { reference_id: string; error: string }[];
}

export interface ValidationJob {
  validation_job_id: string | null;
  validation_job_status: string | null;
  validation_job_error: string | null;
  status: string;
  validation_rows_processed: number;
  validation_rows_total: number;
  percent: number;
}

export interface ImportPlan {
  headline?: string;
  narrative?: string;
}

export interface ImportProgress {
  status: string;
  started_at?: string | null;
  percent: number;
  progress_processed: number;
  progress_total: number;
  imported_clients: number;
  imported_bookings: number;
  skipped_rows: number;
  updated_existing?: number;
  error_message?: string | null;
  repeated_rows_skipped?: number;
  overlapping_appointments?: number;
  /** Once an import has started its earlier steps are read only (web review A6, B1). */
  locked?: boolean;
  /** Until when the import can be undone. */
  undo_available_until?: string | null;
  /** A stopped import can carry on from where it stopped (web review U15). */
  can_retry?: boolean;
}

export interface ExecuteResult {
  ok?: boolean;
  done?: boolean;
  started?: boolean;
  alreadyStarted?: boolean;
  alreadyComplete?: boolean;
  /** The database was out of reach: nothing moved, and the next try should wait. */
  stalled?: boolean;
}

export interface QaReport {
  checked: number;
  matched: number;
  mismatches: unknown[];
  summary: string;
}

export interface RowPreview {
  headers?: string[];
  values?: Record<string, string>;
}

/** `GET /api/import/sessions/[id]/read-preview` (web `read-preview.ts`): how sample rows are read. */
export type DateOrder = 'dd/MM/yyyy' | 'MM/dd/yyyy';

export interface ReadPreviewItem {
  column: string;
  field: string;
  raw: string;
  /** What ResNeo will store, in words; null when it cannot be read. */
  read: string | null;
  /** What happens when it cannot be read. */
  note: string | null;
}

export interface ReadPreview {
  date_order: DateOrder | null;
  date_order_matters: boolean;
  files: { file_id: string; filename: string; rows: { items: ReadPreviewItem[] }[] }[];
}

/** `GET /api/import/sessions/[id]/existing-clients` (web `existing-client-compare.ts`). */
export type ExistingClientDecision = 'update_existing' | 'add_new' | 'skip';
export type AcceptableField = 'name' | 'email' | 'phone';

export interface ExistingCompareField {
  key: 'name' | 'email' | 'phone' | 'address' | 'visits';
  label: string;
  file: string | null;
  resneo: string | null;
  state: 'same' | 'differs' | 'added' | 'kept' | 'none';
  acceptable: boolean;
}

export interface ExistingClientRow {
  file_id: string;
  filename: string;
  row_number: number;
  /** The row in the owner's spreadsheet. */
  sheet_row: number;
  file_name: string;
  matched_name: string;
  via: 'external_id' | 'email' | 'phone' | null;
  decision: ExistingClientDecision | null;
  accept: AcceptableField[];
  fields: ExistingCompareField[];
}

export interface ExistingClientPage {
  total: number;
  undecided: number;
  rows: ExistingClientRow[];
}

/** `GET /api/import/sessions/[id]/report/rows` (web `import-row-report.ts`, review B15). */
export type ReportOutcome = 'Imported' | 'Updated' | 'Left out' | 'Used for matching' | 'Not known';

export interface ReportLine {
  file_id: string;
  filename: string;
  row: number;
  client: string;
  when: string;
  service: string;
  outcome: ReportOutcome;
  reason: string;
}

export interface ReportPage {
  finished: boolean;
  total: number;
  all_rows: number;
  left_out: number;
  files: { file_id: string; filename: string; left_out: number }[];
  lines: ReportLine[];
}
