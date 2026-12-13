/**
 * The import wizard's smaller rules: the hub's status words, the Undo summary, the references
 * step, the Validate step's labels and approval rule, the Import step's clock, value maps and
 * the Upload step's file checks. Ports of the web's helpers; the copy is checked for the rules
 * the app's copy follows (no em-dash, no country names).
 */
import { elapsedLabel, etaLabel, formatElapsed, formatEta, notStartedStep } from '@/lib/import/progress';
import {
  ENTITY_TYPE,
  REFERENCE_TABS,
  bulkCreateOperations,
  createLabelFor,
  createReferenceBody,
  currencySymbolFor,
  defaultCreateDraft,
  othersFor,
  parsePriceMinor,
} from '@/lib/import/references';
import {
  canContinue,
  canResume,
  importedCountsLine,
  importStepRoute,
  IMPORT_STEPS,
  statusLabel,
  statusTone,
} from '@/lib/import/session-status';
import type { BookingReference, ImportProgress, ReferenceCatalog } from '@/lib/import/types';
import { describeImportUndoKept } from '@/lib/import/undo-summary';
import { addRows } from '@/lib/import/services-step-copy';
import { canContinueUpload, importFileAllowed, importFileMimeType, sampleCsv } from '@/lib/import/upload';
import {
  canApproveImport,
  DATE_FORMAT_OPTIONS,
  inClientWords,
} from '@/lib/import/validate-step';
import { valueMapFromRows, valueMapRows } from '@/lib/import/value-map';

describe('hub status', () => {
  const s = (status: string, undone_at: string | null = null) => ({ status, undone_at });
  it('shows "Undone" over the status, and the web tones', () => {
    expect(statusLabel(s('complete', '2026-01-01'))).toBe('Undone');
    expect(statusTone(s('complete', '2026-01-01'))).toBe('danger');
    expect(statusLabel(s('validating'))).toBe('Checking your files');
    expect(statusTone(s('complete'))).toBe('success');
    expect(statusTone(s('importing'))).toBe('brand');
  });
  it('offers Continue while setting up and Resume while importing', () => {
    expect(['uploading', 'mapping', 'validating', 'ready'].every((st) => canContinue(s(st)))).toBe(true);
    expect(canContinue(s('importing'))).toBe(false);
    expect(canResume(s('importing'))).toBe(true);
  });
  it('counts in the venue word and routes to each step', () => {
    expect(importedCountsLine({ imported_clients: 1, imported_bookings: 2 }, 'Member')).toBe('1 member, 2 bookings');
    expect(importStepRoute('a b', 'map')).toBe('/import/a%20b/map');
    expect(IMPORT_STEPS.map((x) => x.key)).toEqual(['upload', 'map', 'review', 'references', 'validate', 'importing']);
  });
});

describe('undo summary', () => {
  it('says who was kept and why, in the venue word', () => {
    const lines = describeImportUndoKept(
      { kept_clients: 2, kept_client_names: ['Ann Lee', 'Bo Chan'], kept_items: 1, kept_item_names: ['Cut'], kept_bookings: 1 },
      'Member',
    );
    expect(lines[0]).toMatch(/^2 members were kept.*Ann Lee, Bo Chan/);
    expect(lines[1]).toMatch(/^1 booking was kept, because money was taken/);
    expect(lines[2]).toMatch(/^1 service or calendar was kept.*Cut\.$/);
    expect(describeImportUndoKept(null, 'Client')).toEqual([]);
  });
});

const catalog = (over: Partial<ReferenceCatalog> = {}): ReferenceCatalog => ({
  bookingModel: 'unified_scheduling',
  serviceItems: [{ id: 'svc-1', name: 'Cut' }],
  calendars: [{ id: 'cal-1', name: 'Emma' }],
  ...over,
});
const ref = (over: Partial<BookingReference>): BookingReference => ({
  id: 'r1',
  reference_type: 'service',
  raw_value: 'Haircut',
  is_resolved: false,
  ...over,
});

describe('references step', () => {
  it('offers each kind of name what it can be matched to, and added as', () => {
    expect(REFERENCE_TABS.map((t) => t.type)).toEqual(['staff', 'service', 'event', 'class', 'resource']);
    expect(othersFor('staff', catalog())[0]?.name).toBe('Emma');
    expect(othersFor('class', catalog())).toEqual([]);
    expect(ENTITY_TYPE.staff).toBe('unified_calendar');
    expect(createLabelFor('staff')).toBe('Add as bookable staff');
    expect(createLabelFor('event')).toBeNull();
  });

  it('seeds the create form from the booking data, 60 minutes by default', () => {
    expect(defaultCreateDraft(ref({}), undefined)).toEqual({ name: 'Haircut', duration: '60', price: '', calendarIds: [], processing: null, category: null, addonOf: null, asAddon: false });
    expect(
      defaultCreateDraft(ref({}), { reference_id: 'r1', suggested_duration_minutes: 45, suggested_price_pence: 3500, sample_count: 3 }),
    ).toMatchObject({ name: 'Haircut', duration: '45', price: '35.00', calendarIds: [] });
  });

  it('reads prices with any symbol, a decimal comma or a thousands comma', () => {
    expect(parsePriceMinor('£35.00')).toBe(3500);
    expect(parsePriceMinor('12,50')).toBe(1250);
    expect(parsePriceMinor('1,200')).toBe(120000);
    expect(parsePriceMinor('')).toBeNull();
    expect(parsePriceMinor('abc')).toBeNull();
    expect(currencySymbolFor('EUR')).toBe('€');
  });

  it('sends the create body and the bulk operations the server takes', () => {
    expect(createReferenceBody(ref({}), { name: ' Cut ', duration: '30', price: '20', calendarIds: ['cal-1'] })).toEqual({
      resolution_action: 'create',
      create_label: 'Cut',
      create_duration_minutes: 30,
      create_price_pence: 2000,
      create_calendar_ids: ['cal-1'],
    });
    expect(createReferenceBody(ref({ reference_type: 'staff', raw_value: 'Emma' }), { name: '', duration: '30', price: '20', calendarIds: [] })).toEqual({
      resolution_action: 'create',
      create_label: 'Emma',
    });
    const draft = { duration: '60', price: '', calendarIds: [] };
    const rows = addRows([
      { reference_id: 'r1', name: 'Haircut', looksLike: null, ...draft },
      { reference_id: 'r2', name: 'Colour', looksLike: 'Full Colour', ...draft },
      { reference_id: 'r5', name: 'Balayage (Long hair)', looksLike: null, ...draft, duration: '180', price: '160' },
      { reference_id: 'r6', name: 'Balayage (Short hair)', looksLike: null, ...draft, duration: '120', price: '100' },
    ]);
    expect(bulkCreateOperations(rows, 'service')).toEqual([
      { reference_id: 'r1', action: 'create', create_label: 'Haircut', create_duration_minutes: 60, create_price_pence: null, create_calendar_ids: [] },
      { reference_id: 'r6', action: 'create', create_label: 'Short hair', create_option_of: 'Balayage', create_duration_minutes: 120, create_price_pence: 10000, create_calendar_ids: [] },
      { reference_id: 'r5', action: 'create', create_label: 'Long hair', create_option_of: 'Balayage', create_duration_minutes: 180, create_price_pence: 16000, create_calendar_ids: [] },
    ]);
  });
});

describe('validate step', () => {
  it('approves only when checked, decided and not yet run', () => {
    const base = { jobError: null, busy: false, started: false, overview: { existing_undecided: 0, setup_missing: false } };
    expect(canApproveImport(base)).toBe(true);
    expect(canApproveImport({ ...base, overview: null })).toBe(false);
    expect(canApproveImport({ ...base, overview: { existing_undecided: 1, setup_missing: false } })).toBe(false);
    expect(canApproveImport({ ...base, overview: { existing_undecided: 0, setup_missing: true } })).toBe(false);
    expect(canApproveImport({ ...base, started: true })).toBe(false);
    expect(canApproveImport({ ...base, jobError: 'stopped' })).toBe(false);
  });

  it("puts the business's own word in the server's labels", () => {
    expect(inClientWords('{clients} who share an email address', 'Member')).toBe('Members who share an email address');
    expect(inClientWords('Rows with the same {client} ID as an earlier row', 'Member')).toBe('Rows with the same member ID as an earlier row');
  });

  it('names the two date formats without a country', () => {
    const labels = DATE_FORMAT_OPTIONS.map((o) => o.label).join(' ');
    expect(labels).not.toMatch(/\b(UK|US|American|British)\b/);
  });
});

describe('import clock', () => {
  const p = (over: Partial<ImportProgress>): ImportProgress => ({
    status: 'importing',
    percent: 50,
    progress_processed: 50,
    progress_total: 100,
    imported_clients: 0,
    imported_bookings: 0,
    skipped_rows: 0,
    ...over,
  });
  it('formats elapsed time and time left', () => {
    expect(formatElapsed(75)).toBe('1m 15s');
    expect(formatEta(30)).toBe('about 30s');
    expect(elapsedLabel(p({}), 1000, 61_000)).toBe('1m');
    expect(etaLabel(p({}), 1000, 11_000)).toBe('about 10s');
    expect(etaLabel(p({ status: 'complete' }), 1000, 11_000)).toBeNull();
  });
  it('sends an unapproved import back to the right step', () => {
    expect(notStartedStep('mapping')).toEqual({ step: 'map', label: 'Back to Map' });
    expect(notStartedStep('ready').step).toBe('validate');
  });
});

describe('value maps', () => {
  it('drops blanks, trims and lets the last row win', () => {
    expect(valueMapFromRows([{ from: ' CXL ', to: 'Cancelled' }, { from: '', to: 'Booked' }, { from: 'CXL', to: 'No-Show' }])).toEqual({ CXL: 'No-Show' });
    expect(valueMapFromRows([])).toBeNull();
    expect(valueMapRows({ value_map: { NS: 'No-Show' } })).toEqual([{ from: 'NS', to: 'No-Show' }]);
  });
});

describe('upload checks', () => {
  it('takes the files the server takes', () => {
    expect(['a.csv', 'b.XLSX', 'c.xls', 'd.tsv', 'e.txt'].every(importFileAllowed)).toBe(true);
    expect(importFileAllowed('f.pdf')).toBe(false);
    expect(importFileMimeType('a.xlsx', 'application/octet-stream')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(importFileMimeType('a.csv', 'text/comma-separated-values')).toBe('text/comma-separated-values');
  });
  it('unlocks Continue once every file is labelled and nothing is reorganising', () => {
    expect(canContinueUpload([], 0)).toBe(false);
    expect(canContinueUpload([{ file_type: 'clients' }], 0)).toBe(true);
    expect(canContinueUpload([{ file_type: 'unknown' }], 0)).toBe(false);
    expect(canContinueUpload([{ file_type: 'bookings', reshape_status: 'pending' }], 0)).toBe(false);
    expect(canContinueUpload([{ file_type: 'bookings' }], 1)).toBe(false);
  });
  it('builds the example files as CSV', () => {
    const { filename, body } = sampleCsv('bookings');
    expect(filename).toBe('sample-bookings.csv');
    expect(body.split('\r\n')[0]).toBe('Date,Time,Client name,Email,Phone,Service,Staff,Price,Status');
    expect(body).toContain('Colour & cut');
  });
});
