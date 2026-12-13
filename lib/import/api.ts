/**
 * The data import routes (`/api/import/sessions/**` on the web), with the staff member's
 * Bearer token. Admin only on the server. The AI and import calls are slow, so each has the
 * timeout the web's own requests allow (Docs/MOBILE_API.md, "Data import wizard over Bearer").
 */
import { useMemo } from 'react';

import { ApiError, apiFetch, apiRawFetch, getApiErrorMessage, refreshExpiredAccessToken } from '@/lib/api/client';
import { FRIENDLY_OFFLINE_ERROR } from '@/lib/api/friendly-errors';
import { formDataFile } from '@/lib/api/form-data-file';
import { EXECUTE_TIMEOUT_MS } from '@/lib/import/progress';
import { pickedFileSize, putToStorage } from '@/lib/import/put-to-storage';
import type {
  AcceptableField,
  ReportPage,
  ServicesCheck,
  ExistingClientDecision,
  ExistingClientPage,
  ReadPreview,
  BulkCreateResult,
  ExecuteResult,
  ExtractResult,
  ImportPlan,
  IssueOverview,
  IssueRowShown,
  ImportProgress,
  MappingRow,
  QaReport,
  ReferenceCatalog,
  ListedOnly,
  ReferenceDefault,
  ReshapeResult,
  RowPreview,
  SessionDetail,
  UploadResult,
  ValidationJob,
} from '@/lib/import/types';
import { currentAccessToken, useAccessToken } from '@/lib/queries/useAccessToken';

const BASE = '/api/import/sessions';
/** Says this app has the Check your services step, so the server answers with what to check. */
const HAS_SERVICES_CHECK = { 'x-import-services-check': '1' };
const enc = encodeURIComponent;

/** A minute or two: the AI mapping and reference stages. */
const AI_TIMEOUT_MS = 150_000;
/** The reshape can run for the server's full 300 seconds. */
const RESHAPE_TIMEOUT_MS = 300_000;
/** The largest file that fits through our own server (the web's `IMPORT_SMALL_UPLOAD_BYTES`). */
const SMALL_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Uploads and the background starts. */
const SLOW_TIMEOUT_MS = 120_000;

/**
 * The sentence to show for a failed call. The import routes put the readable sentence in
 * `message` beside a terse `error` (the web prefers `message`), so this does too.
 */
export function importErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const body = error.body as { message?: unknown; error?: unknown } | undefined;
    if (body && typeof body.message === 'string' && body.message.trim()) return body.message;
    // The app's general words for a server error hide what went wrong. The import routes say it in a
    // sentence, so that is shown (web review U14).
    if (error.status >= 500 && typeof body?.error === 'string' && /\s.*[.!?]$/.test(body.error.trim())) return body.error.trim();
    return error.message || fallback;
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

/** The `code` of a refused import call, when it carries one. */
export function importErrorCode(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const code = (error.body as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? code : null;
}

function json(method: string, body?: unknown): RequestInit {
  return { method, body: body === undefined ? undefined : JSON.stringify(body) };
}

/**
 * The routes, with the token read at call time: a token refreshed mid-step is picked up without
 * the screen seeing a new object (which would re-run its load and drop unsaved edits).
 */
export function createImportApi(token: string | null | (() => string | null)) {
  const current = () => (typeof token === 'function' ? token() : token);
  const call = <T>(path: string, init: RequestInit & { timeoutMs?: number } = {}) =>
    apiFetch<T>(path, { accessToken: current(), ...init });

  return {
    getSession: (id: string) => call<SessionDetail>(`${BASE}/${enc(id)}`),
    readPreview: (id: string) => call<ReadPreview>(`${BASE}/${enc(id)}/read-preview`),
    patchSettings: (id: string, settings: Record<string, unknown>) =>
      call<{ session?: unknown }>(`${BASE}/${enc(id)}`, json('PATCH', { session_settings: settings })),

    /**
     * The file goes straight to storage and the server then reads it (web QA CLI-F14), because the
     * host refuses a request over about 4.5 MB. When storage will not take it, a small file still
     * fits through the server.
     */
    uploadFile: async (id: string, file: { uri: string; name: string; mimeType: string; size?: number | null }) => {
      const size = await pickedFileSize(file.uri, file.size);
      const signed = await call<{ signed_url: string; path: string; content_type?: string }>(
        `${BASE}/${enc(id)}/files/upload-url`,
        json('POST', { file_name: file.name, file_size_bytes: size }),
      );
      if (await putToStorage(signed.signed_url, file.uri, signed.content_type || file.mimeType)) {
        return call<UploadResult>(`${BASE}/${enc(id)}/files/register`, {
          ...json('POST', { path: signed.path, file_name: file.name, file_type: 'unknown' }),
          timeoutMs: SLOW_TIMEOUT_MS,
        });
      }
      if (size > SMALL_UPLOAD_BYTES) throw new Error('The upload did not finish. Check your connection, then try again.');
      const fd = new FormData();
      fd.append('file', formDataFile(file.uri, file.name, file.mimeType));
      fd.append('file_type', 'unknown');
      return call<UploadResult>(`${BASE}/${enc(id)}/files`, { method: 'POST', body: fd, timeoutMs: SLOW_TIMEOUT_MS });
    },
    setFileType: (id: string, fileId: string, fileType: string) =>
      call<{ ok: boolean }>(`${BASE}/${enc(id)}/files/${enc(fileId)}`, json('PATCH', { file_type: fileType })),
    removeFile: (id: string, fileId: string) =>
      call<{ ok: boolean }>(`${BASE}/${enc(id)}/files/${enc(fileId)}`, { method: 'DELETE' }),
    reshapeFile: (id: string, fileId: string) =>
      call<ReshapeResult>(`${BASE}/${enc(id)}/files/${enc(fileId)}/reshape`, { method: 'POST', timeoutMs: RESHAPE_TIMEOUT_MS }),
    undoReshape: (id: string, fileId: string) =>
      call<{ ok: boolean }>(`${BASE}/${enc(id)}/files/${enc(fileId)}/reshape`, { method: 'DELETE', timeoutMs: SLOW_TIMEOUT_MS }),
    getRow: (id: string, fileId: string, row: number) =>
      call<RowPreview>(`${BASE}/${enc(id)}/files/${enc(fileId)}/row?row=${row}`),

    aiMapFile: (id: string, fileId: string, mode?: 'fill') =>
      call<{ ok?: boolean; message?: string }>(
        `${BASE}/${enc(id)}/files/${enc(fileId)}/ai-map${mode ? `?mode=${mode}` : ''}`,
        { method: 'POST', timeoutMs: AI_TIMEOUT_MS },
      ),
    saveMappings: (id: string, mappings: MappingRow[]) =>
      call<{ ok: boolean }>(`${BASE}/${enc(id)}/mappings/bulk`, json('POST', { mappings })),
    updateMapping: (id: string, mappingId: string, patch: Record<string, unknown>) =>
      call<{ ok: boolean }>(`${BASE}/${enc(id)}/mappings/${enc(mappingId)}`, json('PUT', patch)),

    extractReferences: (id: string) =>
      call<ExtractResult>(`${BASE}/${enc(id)}/extract-references`, { method: 'POST', timeoutMs: SLOW_TIMEOUT_MS }),
    aiMapReferences: (id: string) =>
      call<{ ok?: boolean }>(`${BASE}/${enc(id)}/ai-map-references`, { method: 'POST', timeoutMs: AI_TIMEOUT_MS }),
    referenceCatalog: (id: string) => call<ReferenceCatalog>(`${BASE}/${enc(id)}/reference-catalog`),
    referenceDefaults: (id: string) => call<{ suggestions?: ReferenceDefault[]; listed_only?: ListedOnly[] }>(`${BASE}/${enc(id)}/reference-defaults`),
    /** Adds the service list's other services, on these calendars. */
    servicesFromList: (id: string, names: string[], calendarIds: string[]) =>
      call<{ created?: number }>(`${BASE}/${enc(id)}/services-from-list`, { ...json('POST', { names, calendar_ids: calendarIds }), timeoutMs: SLOW_TIMEOUT_MS }),
    resolveReference: (id: string, referenceId: string, body: Record<string, unknown>) =>
      call<{ ok: boolean }>(`${BASE}/${enc(id)}/references/${enc(referenceId)}`, json('PATCH', body)),
    bulkReferences: (id: string, operations: Record<string, unknown>[]) =>
      call<BulkCreateResult>(`${BASE}/${enc(id)}/references/bulk`, { ...json('POST', { operations }), timeoutMs: SLOW_TIMEOUT_MS }),

    servicesCheck: (id: string) => call<ServicesCheck>(`${BASE}/${enc(id)}/services-check`, { timeoutMs: SLOW_TIMEOUT_MS }),
    /** "Looks right": answers the cards as they are now. */
    confirmService: (id: string, serviceId: string, fingerprint: string) =>
      call<ServicesCheck>(`${BASE}/${enc(id)}/services-check`, {
        ...json('POST', { service_id: serviceId, fingerprint }),
        timeoutMs: SLOW_TIMEOUT_MS,
      }),
    /** Several services that agree with the file, at once. Any that changed stay to check. */
    confirmServices: (id: string, services: { service_id: string; fingerprint: string }[]) =>
      call<ServicesCheck>(`${BASE}/${enc(id)}/services-check`, { ...json('POST', { services }), timeoutMs: SLOW_TIMEOUT_MS }),
    /** Offers a service on more calendars, as its own form would. */
    offerServiceOn: (serviceId: string, calendarIds: string[]) =>
      call<unknown>('/api/venue/appointment-services', json('PATCH', { id: serviceId, calendars: { add: calendarIds, remove: [] } })),
    /** A service added with the full form for this import: logged, so Undo removes it. */
    recordCreatedService: (id: string, serviceId: string) =>
      call<{ ok: boolean }>(`${BASE}/${enc(id)}/record-created-entity`, json('POST', { entity_id: serviceId, entity_type: 'service_item' })),

    startValidation: (id: string, settings?: Record<string, unknown>) =>
      call<{ jobId?: string; message?: string }>(`${BASE}/${enc(id)}/validate`, {
        ...json('POST', settings ? { session_settings: settings } : {}),
        headers: HAS_SERVICES_CHECK,
        timeoutMs: SLOW_TIMEOUT_MS,
      }),
    validationJob: (id: string) => call<ValidationJob>(`${BASE}/${enc(id)}/validate`),
    existingClients: (id: string, offset: number, limit = 10) =>
      call<ExistingClientPage>(`${BASE}/${enc(id)}/existing-clients?offset=${offset}&limit=${limit}`),
    saveExistingClient: (
      id: string,
      body: { file_id: string; row_number: number; decision?: ExistingClientDecision; accept?: AcceptableField[] },
    ) => call<{ ok: boolean }>(`${BASE}/${enc(id)}/existing-clients`, json('PATCH', body)),
    issueOverview: (id: string) => call<IssueOverview>(`${BASE}/${enc(id)}/issues`),
    issueRows: (id: string, type: string, offset: number, limit: number) =>
      call<{ total: number; rows: IssueRowShown[] }>(`${BASE}/${enc(id)}/issues?type=${enc(type)}&offset=${offset}&limit=${limit}`),
    decideIssue: (id: string, issueId: string, decision: string) =>
      call<{ ok: boolean }>(`${BASE}/${enc(id)}/issues/${enc(issueId)}`, json('PATCH', { user_decision: decision })),
    decideIssueType: (id: string, issueType: string, decision: string) =>
      call<{ ok: boolean }>(`${BASE}/${enc(id)}/issues/bulk-decide`, json('PATCH', { issue_type: issueType, user_decision: decision })),
    plan: (id: string) => call<ImportPlan>(`${BASE}/${enc(id)}/plan`, { timeoutMs: AI_TIMEOUT_MS }),

    approve: (id: string) =>
      call<ExecuteResult>(`${BASE}/${enc(id)}/execute`, {
        ...json('POST', { approve: true }),
        headers: HAS_SERVICES_CHECK,
        timeoutMs: EXECUTE_TIMEOUT_MS,
      }),
    executeBatch: (id: string) =>
      call<ExecuteResult>(`${BASE}/${enc(id)}/execute`, { ...json('POST', {}), timeoutMs: EXECUTE_TIMEOUT_MS }),
    progress: (id: string) => call<ImportProgress>(`${BASE}/${enc(id)}/progress`),
    retryImport: (id: string) => call<{ ok: boolean; resumed: boolean }>(`${BASE}/${enc(id)}/retry`, { method: 'POST' }),
    remindersOff: (id: string) => call<{ upcoming_off: number }>(`${BASE}/${enc(id)}/reminders`),
    turnOnReminders: (id: string) =>
      call<{ ok: boolean; turned_on: number }>(`${BASE}/${enc(id)}/reminders`, { method: 'POST', timeoutMs: SLOW_TIMEOUT_MS }),
    qa: (id: string) => call<{ report?: QaReport }>(`${BASE}/${enc(id)}/qa`, { method: 'POST', timeoutMs: AI_TIMEOUT_MS }),

    /** The import report, as CSV text (the route answers `text/csv`, not JSON). */
    reportCsv: (id: string) => fetchReportCsv(current(), id),
    /** The plain report a page at a time (web `report/rows`, review B15). */
    reportRows: (id: string, offset: number, leftOutOnly = false) =>
      call<ReportPage>(`${BASE}/${enc(id)}/report/rows?offset=${offset}&limit=50${leftOutOnly ? '&show=left_out' : ''}`, {
        timeoutMs: SLOW_TIMEOUT_MS,
      }),
    /** One file's rows not imported, as CSV text, in its own columns. */
    notImportedCsv: (id: string, fileId: string) => fetchReportCsv(current(), id, `/not-imported?file_id=${enc(fileId)}`),
  };
}

export type ImportApi = ReturnType<typeof createImportApi>;

/** The import routes with the signed-in staff member's token. Stable for the screen's life. */
export function useImportApi(): ImportApi {
  // Subscribing keeps the shared token cache current while the screen is open.
  useAccessToken();
  return useMemo(() => createImportApi(currentAccessToken), []);
}

async function fetchReportCsv(accessToken: string | null, sessionId: string, suffix = ''): Promise<string> {
  const path = `${BASE}/${enc(sessionId)}/report${suffix}`;
  const attempt = async (token: string | null) => {
    let res: Response;
    try {
      res = await apiRawFetch(path, { headers: { Accept: 'text/csv', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    } catch {
      throw new ApiError(FRIENDLY_OFFLINE_ERROR, 0);
    }
    const text = await res.text();
    if (!res.ok) {
      let body: unknown = null;
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
      throw new ApiError(getApiErrorMessage(body, res.status), res.status, body);
    }
    return text;
  };
  try {
    return await attempt(accessToken);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && accessToken) {
      const fresh = await refreshExpiredAccessToken(accessToken);
      if (fresh) return attempt(fresh);
    }
    throw e;
  }
}
