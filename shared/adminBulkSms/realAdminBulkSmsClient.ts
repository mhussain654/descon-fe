// Real AdminBulkSmsClient implementation, calling the backend documented in
// descon-be's openapi.yaml (see ./types.ts for the endpoint list).
//
// Authentication goes through StaffAuthClient.authenticatedDataRequest, so a
// 404/422/429's own shape reaches this file intact (same as
// realAdminBulkCallsClient.ts). Starting a batch sends the caller's Idempotency-Key.
import type { ApiClient, ApiError } from '../api-client';
import type { StaffAuthClient, StaffAuthError } from '../auth/staffTypes';
import type { SmsDeliveryStatus, SmsLocale } from '../adminCandidateSms/types';
import type {
  AdminBulkSmsClient,
  AdminBulkSmsError,
  AdminBulkSmsErrorCode,
  BulkSmsBatch,
  BulkSmsBatchItem,
  BulkSmsCandidateRow,
  BulkSmsCandidatesQuery,
  BulkSmsCandidatesResult,
  BulkSmsPagination,
  BulkSmsState,
  BulkSmsSummary,
  BulkSmsTemplate,
  StartBulkSmsInput,
} from './types';
import { displayRegistrationNumber } from '../registrationNumber';
import { downloadStaffCsv } from '../staffExports/downloadStaffCsv';
import { staffActorName } from '../staffActors/staffActor';

export interface TemplateResponse {
  message_code: string;
  name: string | null;
  locales: SmsLocale[];
  variables: string[];
}

interface CandidateRowResponse {
  id: string;
  full_name: string;
  registration_number: number | null;
  mobile_number_masked: string;
  sms_state: BulkSmsState;
  last_sms: { status: SmsDeliveryStatus; created_at: string; sent_at: string | null } | null;
}

interface BatchItemResponse {
  id: string;
  candidate: { id: string; full_name: string; mobile_number_masked: string };
  status: SmsDeliveryStatus;
  error_code: string | null;
  locale: SmsLocale;
  sent_at: string | null;
}

export interface BatchResponse {
  id: string;
  message_code: string;
  message_name: string | null;
  workflow_stage_code: string | null;
  filters: Record<string, string> | null;
  requested_limit: number;
  selected_count: number;
  counts: Partial<Record<SmsDeliveryStatus, number>>;
  send_interval_seconds: number;
  sends_until: string;
  created_by: { id: string; role: string; name: string | null };
  created_at: string;
  items?: BatchItemResponse[];
}

export interface RealAdminBulkSmsClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  /** Read fresh on every call so a language switch is reflected immediately. */
  getLocale: () => 'en' | 'ur';
}

const STATUSES: SmsDeliveryStatus[] = ['pending', 'sent', 'failed', 'skipped'];

export function toTemplate(data: TemplateResponse): BulkSmsTemplate {
  return { messageCode: data.message_code, name: data.name ?? undefined, locales: data.locales ?? [], variables: data.variables ?? [] };
}

function toCandidateRow(data: CandidateRowResponse): BulkSmsCandidateRow {
  return {
    id: data.id,
    fullName: data.full_name,
    registrationNumber: displayRegistrationNumber(data.registration_number) || undefined,
    mobileNumberMasked: data.mobile_number_masked,
    smsState: data.sms_state,
    lastSms: data.last_sms
      ? { status: data.last_sms.status, createdAt: data.last_sms.created_at, sentAt: data.last_sms.sent_at ?? undefined }
      : undefined,
  };
}

function toBatchItem(data: BatchItemResponse): BulkSmsBatchItem {
  return {
    id: data.id,
    candidate: { id: data.candidate.id, fullName: data.candidate.full_name, mobileNumberMasked: data.candidate.mobile_number_masked },
    status: data.status,
    errorCode: data.error_code ?? undefined,
    locale: data.locale,
    sentAt: data.sent_at ?? undefined,
  };
}

export function toBatch(data: BatchResponse): BulkSmsBatch {
  return {
    id: data.id,
    messageCode: data.message_code,
    messageName: data.message_name ?? undefined,
    workflowStageCode: data.workflow_stage_code ?? null,
    filters: data.filters ?? {},
    requestedLimit: data.requested_limit,
    selectedCount: data.selected_count,
    counts: Object.fromEntries(STATUSES.map((status) => [status, data.counts?.[status] ?? 0])) as Record<SmsDeliveryStatus, number>,
    sendIntervalSeconds: data.send_interval_seconds,
    sendsUntil: data.sends_until,
    createdBy: { id: data.created_by.id, role: data.created_by.role, name: staffActorName(data.created_by) },
    createdAt: data.created_at,
    items: data.items ? data.items.map(toBatchItem) : undefined,
  };
}

function numberField(value: Record<string, unknown>, key: string): number {
  return typeof value[key] === 'number' ? (value[key] as number) : 0;
}

export function toPagination(raw: unknown): BulkSmsPagination {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    page: numberField(value, 'page') || 1,
    perPage: numberField(value, 'per_page'),
    totalCount: numberField(value, 'total_count'),
    totalPages: numberField(value, 'total_pages'),
  };
}

function toSummary(raw: unknown): BulkSmsSummary {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { matching: numberField(value, 'matching'), sent: numberField(value, 'sent'), remaining: numberField(value, 'remaining') };
}

/** Without a page (the export) the whole filtered list is asked for. */
function buildCandidatesQuery(query: Omit<BulkSmsCandidatesQuery, 'page' | 'pageSize'> & { page?: number; pageSize?: number }): string {
  const params = new URLSearchParams();
  params.set('message_code', query.messageCode);
  if (query.stageCode) params.set('filter[status]', query.stageCode);
  if (query.countryCode) params.set('filter[country_code]', query.countryCode);
  if (query.registeredFrom) params.set('filter[registered_from]', query.registeredFrom);
  if (query.registeredTo) params.set('filter[registered_to]', query.registeredTo);
  if (query.search) params.set('search', query.search);
  params.set('sent', query.sent);
  if (query.sent !== 'not_sent' && query.sentBefore) params.set('sent_before', query.sentBefore);
  if (query.page) params.set('page[number]', String(query.page));
  if (query.pageSize) params.set('page[size]', String(query.pageSize));
  return `?${params.toString()}`;
}

/** Maps the backend's ErrorItem.code to the shared error taxonomy. */
const SERVER_CODE_TO_ERROR: Partial<Record<string, AdminBulkSmsErrorCode>> = {
  validation_failed: 'VALIDATION_FAILED',
  idempotency_conflict: 'IDEMPOTENCY_CONFLICT',
  missing_idempotency_key: 'MISSING_IDEMPOTENCY_KEY',
  invalid_idempotency_key: 'MISSING_IDEMPOTENCY_KEY',
  idempotency_in_progress: 'RATE_LIMITED',
  inactive_account: 'INACTIVE_ACCOUNT',
  bulk_sms_nothing_to_send: 'NOTHING_TO_SEND',
};

/** A StaffAuthError (from authenticatedDataRequest's own refresh-and-retry path) has no `status`. */
function isStaffAuthError(error: unknown): error is StaffAuthError {
  return !!error && typeof error === 'object' && 'code' in error && !('status' in error);
}

function fromStatus(apiError: ApiError): AdminBulkSmsError {
  if (apiError.status === 403) return { code: 'FORBIDDEN', message: apiError.message };
  if (apiError.status === 404) return { code: 'NOT_FOUND', message: apiError.message };
  if (apiError.status === 409) return { code: 'IDEMPOTENCY_CONFLICT', message: apiError.message };
  if (apiError.status === 422) return { code: 'VALIDATION_FAILED', message: apiError.message, field: apiError.field };
  if (apiError.status === 429) return { code: 'RATE_LIMITED', message: apiError.message };
  if (apiError.status >= 500) return { code: 'SERVER_ERROR' };
  return { code: 'UNKNOWN', message: apiError.message };
}

export function toBulkSmsError(error: unknown): AdminBulkSmsError {
  if (isStaffAuthError(error)) {
    if (error.code === 'SESSION_EXPIRED' || error.code === 'NETWORK_ERROR' || error.code === 'OFFLINE') return { code: error.code };
    return { code: 'UNKNOWN' };
  }

  const apiError = error as ApiError;
  if (!apiError || typeof apiError !== 'object' || !('code' in apiError)) return { code: 'UNKNOWN' };
  if (apiError.code === 'OFFLINE') return { code: 'OFFLINE' };
  if (apiError.code === 'NETWORK_ERROR' || apiError.code === 'TIMEOUT') return { code: 'NETWORK_ERROR' };
  if (apiError.code === 'CANCELLED') return { code: 'UNKNOWN' };

  const mapped = apiError.serverCode ? SERVER_CODE_TO_ERROR[apiError.serverCode] : undefined;
  if (mapped) return { code: mapped, message: apiError.message, field: apiError.field };
  return fromStatus(apiError);
}

function startBody(input: StartBulkSmsInput) {
  const filter: Record<string, string> = {};
  if (input.countryCode) filter.country_code = input.countryCode;
  if (input.registeredFrom) filter.registered_from = input.registeredFrom;
  if (input.registeredTo) filter.registered_to = input.registeredTo;
  const again = input.sent && input.sent !== 'not_sent';
  return {
    bulk_sms: {
      message_code: input.messageCode,
      workflow_stage_code: input.stageCode || null,
      limit: input.limit,
      ...(again ? { sent: input.sent, ...(input.sentBefore ? { sent_before: input.sentBefore } : {}) } : {}),
      ...(input.search ? { search: input.search } : {}),
      ...(Object.keys(filter).length > 0 ? { filter } : {}),
    },
  };
}

export function createAdminBulkSmsClient(options: RealAdminBulkSmsClientOptions): AdminBulkSmsClient {
  const { apiClient, staffAuthClient, getLocale } = options;

  const headers = (token: string, extra: Record<string, string> = {}) => ({
    Authorization: `Bearer ${token}`,
    'X-Locale': getLocale(),
    ...extra,
  });

  async function guarded<T>(request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (error) {
      throw toBulkSmsError(error);
    }
  }

  function required<T>(data: T | undefined): T {
    if (data === undefined) throw { code: 'UNKNOWN' } satisfies AdminBulkSmsError;
    return data;
  }

  return {
    listTemplates: () =>
      guarded(async () => {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.get<TemplateResponse[]>('/admin/bulk_sms/templates', { headers: headers(token) })
        );
        return Array.isArray(data) ? data.map(toTemplate) : [];
      }),

    exportCandidates: (query: Omit<BulkSmsCandidatesQuery, 'page' | 'pageSize'>) =>
      guarded(async () => {
        const file = await downloadStaffCsv({
          apiClient, staffAuthClient, getLocale, path: `/admin/bulk_sms/export${buildCandidatesQuery(query)}`, name: 'bulk-sms',
        });
        if (!file) throw { code: 'UNKNOWN' } satisfies AdminBulkSmsError;
        return file;
      }),

    listCandidates: (query: BulkSmsCandidatesQuery) =>
      guarded(async (): Promise<BulkSmsCandidatesResult> => {
        const result = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.getWithMeta<CandidateRowResponse[]>(`/admin/bulk_sms/candidates${buildCandidatesQuery(query)}`, {
            headers: headers(token),
          })
        );
        const envelope = required(result);
        const meta = (envelope.meta ?? {}) as { pagination?: unknown; summary?: unknown; batch_limit?: unknown; per_minute?: unknown };
        return {
          candidates: Array.isArray(envelope.data) ? envelope.data.map(toCandidateRow) : [],
          pagination: toPagination(meta.pagination),
          summary: toSummary(meta.summary),
          batchLimit: typeof meta.batch_limit === 'number' ? meta.batch_limit : 0,
          perMinute: typeof meta.per_minute === 'number' ? meta.per_minute : 0,
        };
      }),

    startBatch: (input: StartBulkSmsInput) =>
      guarded(async () => {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.post<BatchResponse>('/admin/bulk_sms', startBody(input), {
            headers: headers(token, { 'Idempotency-Key': input.idempotencyKey }),
          })
        );
        return toBatch(required(data));
      }),

    listBatches: () =>
      guarded(async () => {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.get<BatchResponse[]>('/admin/bulk_sms', { headers: headers(token) })
        );
        return Array.isArray(data) ? data.map(toBatch) : [];
      }),

    getBatch: (id: string) =>
      guarded(async () => {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.get<BatchResponse>(`/admin/bulk_sms/${encodeURIComponent(id)}`, { headers: headers(token) })
        );
        return toBatch(required(data));
      }),
  };
}
