// Real AdminDocumentDownloadsClient (see ./types.ts for the endpoints). Goes
// through StaffAuthClient.authenticatedDataRequest, so a 422's message reaches
// the page. Asking for a ZIP carries the caller's Idempotency-Key.
import type { ApiClient, ApiError } from '../api-client';
import type { StaffAuthClient, StaffAuthError } from '../auth/staffTypes';
import { toStaffActorRef } from '../staffActors/staffActor';
import { displayRegistrationNumber } from '../registrationNumber';
import type {
  AdminDocumentDownloadsClient,
  AdminDocumentDownloadsError,
  CandidateSet,
  CreateDocumentDownloadInput,
  DocumentDownload,
  DocumentDownloadCandidate,
  DocumentDownloadFilters,
  DocumentDownloadStatus,
  DocumentSizes,
  DocumentTypeOption,
  FileTotals,
  SetTotals,
} from './types';

type Totals = { file_count?: number; byte_size?: number; candidate_count?: number };
type Sizes = { all?: Totals; verified?: Totals };
type Reference = { code: string; name: string } | null;

export interface CandidateResponse {
  id: string;
  full_name: string;
  cnic: string;
  registration_number: number | string | null;
  status_code: string;
  country: Reference;
  craft: Reference;
  documents: Sizes;
}

export interface DownloadResponse {
  id: string;
  status: string;
  document_set: string;
  candidate_set?: string;
  group_id?: string;
  part_number?: number;
  part_count?: number;
  filter_codes: string[];
  document_types?: { code: string; name: string }[];
  requested_by: { id: string; role: string; name: string | null } | null;
  candidate_count: number;
  processed_count: number;
  file_count: number;
  byte_size: number | null;
  estimated_byte_size: number;
  created_at: string;
  completed_at: string | null;
  expires_at: string | null;
}

export interface RealAdminDocumentDownloadsClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  /** Read fresh on every call so a language switch is reflected immediately. */
  getLocale: () => 'en' | 'ur';
}

const HISTORY_PAGE_SIZE = 20;
const CANDIDATE_PAGE_SIZE = 50;
/** One candidate's ZIP is written while the request waits. */
const ARCHIVE_TIMEOUT_MS = 120_000;
const STATUSES: DocumentDownloadStatus[] = ['queued', 'building', 'ready', 'failed', 'expired', 'deleted'];

const totals = (value?: Totals): FileTotals => ({ fileCount: value?.file_count ?? 0, byteSize: value?.byte_size ?? 0 });
const sizes = (value?: Sizes): DocumentSizes => ({ all: totals(value?.all), verified: totals(value?.verified) });
const setTotals = (value?: Totals): SetTotals => ({ candidateCount: value?.candidate_count ?? 0, ...totals(value) });
const reference = (value: Reference) => (value ? { code: value.code, name: value.name } : undefined);
const documentTypes = (value: unknown): DocumentTypeOption[] =>
  Array.isArray(value) ? value.map((type: { code: string; name: string }) => ({ code: type.code, name: type.name })) : [];

function toCandidate(data: CandidateResponse): DocumentDownloadCandidate {
  return {
    id: data.id,
    fullName: data.full_name,
    cnic: data.cnic,
    registrationNumber: displayRegistrationNumber(data.registration_number) || undefined,
    stageCode: data.status_code,
    country: reference(data.country),
    craft: reference(data.craft),
    documents: sizes(data.documents),
  };
}

export function toDocumentDownload(data: DownloadResponse): DocumentDownload {
  return {
    id: data.id,
    status: STATUSES.includes(data.status as DocumentDownloadStatus) ? (data.status as DocumentDownloadStatus) : 'failed',
    documentSet: data.document_set === 'verified' ? 'verified' : 'all',
    candidateSet: (data.candidate_set === 'everyone' ? 'everyone' : 'with_documents') as CandidateSet,
    groupId: data.group_id ?? data.id,
    partNumber: data.part_number ?? 1,
    partCount: data.part_count ?? 1,
    filterCodes: Array.isArray(data.filter_codes) ? data.filter_codes : [],
    documentTypes: documentTypes(data.document_types),
    requestedBy: toStaffActorRef(data.requested_by),
    candidateCount: data.candidate_count,
    processedCount: data.processed_count,
    fileCount: data.file_count,
    byteSize: data.byte_size ?? undefined,
    estimatedByteSize: data.estimated_byte_size,
    createdAt: data.created_at,
    completedAt: data.completed_at ?? undefined,
    expiresAt: data.expires_at ?? undefined,
  };
}

/** The candidate list's own search and filter parameters, plus `document_status` and the document types to count. */
export function filterQuery(filters: DocumentDownloadFilters): string[] {
  const parts: [string, string | undefined][] = [
    ['search', filters.search?.trim() || undefined],
    ['filter[status]', filters.stageCode],
    ['filter[country_code]', filters.countryCode],
    ['filter[craft_code]', filters.craftCode],
    ['filter[document_status]', filters.documentStatus],
  ];
  const types = (filters.documentTypeCodes ?? []).map((code): [string, string] => ['document_type_codes[]', code]);
  return [...parts, ...types].filter(([, value]) => value).map(([name, value]) => `${name}=${encodeURIComponent(value as string)}`);
}

function createBody({ documentSet, candidateSet, candidateIds, filters = {} }: CreateDocumentDownloadInput) {
  const filter = {
    ...(filters.stageCode ? { status: filters.stageCode } : {}),
    ...(filters.countryCode ? { country_code: filters.countryCode } : {}),
    ...(filters.craftCode ? { craft_code: filters.craftCode } : {}),
    ...(filters.documentStatus ? { document_status: filters.documentStatus } : {}),
  };
  return {
    document_download: {
      document_set: documentSet,
      candidate_set: candidateSet,
      ...(candidateIds ? { candidate_ids: candidateIds } : {}),
      ...(filters.documentTypeCodes?.length ? { document_type_codes: filters.documentTypeCodes } : {}),
      ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      ...(Object.keys(filter).length ? { filter } : {}),
    },
  };
}

/** A StaffAuthError (from authenticatedDataRequest's own refresh-and-retry path) has no `status`. */
function isStaffAuthError(error: unknown): error is StaffAuthError {
  return !!error && typeof error === 'object' && 'code' in error && !('status' in error);
}

export function toDocumentDownloadsError(error: unknown): AdminDocumentDownloadsError {
  if (isStaffAuthError(error)) {
    if (error.code === 'SESSION_EXPIRED' || error.code === 'NETWORK_ERROR' || error.code === 'OFFLINE') return { code: error.code };
    return { code: 'UNKNOWN' };
  }

  const apiError = error as ApiError;
  if (!apiError || typeof apiError !== 'object' || !('code' in apiError)) return { code: 'UNKNOWN' };
  if (apiError.code === 'OFFLINE') return { code: 'OFFLINE' };
  if (apiError.code === 'NETWORK_ERROR' || apiError.code === 'TIMEOUT') return { code: 'NETWORK_ERROR' };
  if (apiError.code === 'CANCELLED') return { code: 'UNKNOWN' };

  const message = apiError.message;
  if (apiError.status === 403) return { code: apiError.serverCode === 'inactive_account' ? 'INACTIVE_ACCOUNT' : 'FORBIDDEN', message };
  if (apiError.status === 409) return { code: 'IDEMPOTENCY_CONFLICT', message };
  if (apiError.status === 422) return { code: 'VALIDATION_FAILED', message };
  if (apiError.status >= 500) return { code: 'SERVER_ERROR' };
  return { code: 'UNKNOWN', message };
}

export function createAdminDocumentDownloadsClient(options: RealAdminDocumentDownloadsClientOptions): AdminDocumentDownloadsClient {
  const { apiClient, staffAuthClient, getLocale } = options;

  const headers = (token: string, extra: Record<string, string> = {}) => ({
    Authorization: `Bearer ${token}`,
    'X-Locale': getLocale(),
    ...extra,
  });

  async function guarded<T>(request: (token: string) => Promise<T>): Promise<NonNullable<T>> {
    try {
      const result = await staffAuthClient.authenticatedDataRequest(request);
      if (result === undefined || result === null) throw { code: 'UNKNOWN' };
      return result as NonNullable<T>;
    } catch (error) {
      throw toDocumentDownloadsError(error);
    }
  }

  type Pagination = { page?: number; total_pages?: number };

  return {
    async listCandidates(filters, page) {
      const query = [...filterQuery(filters), `page[number]=${page}`, `page[size]=${CANDIDATE_PAGE_SIZE}`].join('&');
      const envelope = await guarded((token) =>
        apiClient.getWithMeta<CandidateResponse[]>(`/admin/document_downloads/candidates?${query}`, { headers: headers(token) })
      );
      const meta = (envelope.meta ?? {}) as {
        pagination?: Pagination;
        totals?: Sizes & { candidate_count?: number };
        limits?: { max_candidates?: number; max_parts?: number; seconds_per_file?: number; bytes_per_second?: number; kept_for_hours?: number };
        document_types?: { code: string; name: string }[];
      };
      return {
        candidates: Array.isArray(envelope.data) ? envelope.data.map(toCandidate) : [],
        page: meta.pagination?.page ?? page,
        totalPages: meta.pagination?.total_pages ?? 1,
        totals: { candidateCount: meta.totals?.candidate_count ?? 0, all: setTotals(meta.totals?.all), verified: setTotals(meta.totals?.verified) },
        limits: {
          maxCandidates: meta.limits?.max_candidates ?? 200,
          maxParts: meta.limits?.max_parts ?? 10,
          secondsPerFile: meta.limits?.seconds_per_file ?? 0.5,
          bytesPerSecond: meta.limits?.bytes_per_second ?? 2 * 1024 * 1024,
          keptForHours: meta.limits?.kept_for_hours ?? 48,
        },
        documentTypes: documentTypes(meta.document_types),
      };
    },

    async list(page) {
      const envelope = await guarded((token) =>
        apiClient.getWithMeta<DownloadResponse[]>(`/admin/document_downloads?page[number]=${page}&page[size]=${HISTORY_PAGE_SIZE}`, {
          headers: headers(token),
        })
      );
      const pagination = ((envelope.meta ?? {}) as { pagination?: Pagination }).pagination;
      return {
        downloads: Array.isArray(envelope.data) ? envelope.data.map(toDocumentDownload) : [],
        page: pagination?.page ?? page,
        totalPages: pagination?.total_pages ?? 1,
      };
    },

    async get(id) {
      return toDocumentDownload(
        await guarded((token) => apiClient.get<DownloadResponse>(`/admin/document_downloads/${encodeURIComponent(id)}`, { headers: headers(token) }))
      );
    },

    async create(input) {
      const data = await guarded((token) =>
        apiClient.post<DownloadResponse[] | DownloadResponse>('/admin/document_downloads', createBody(input), {
          headers: headers(token, { 'Idempotency-Key': input.idempotencyKey }),
        })
      );
      return (Array.isArray(data) ? data : [data]).map(toDocumentDownload);
    },

    async access(id) {
      const data = await guarded((token) =>
        apiClient.post<{ url: string; expires_at: string }>(`/admin/document_downloads/${encodeURIComponent(id)}/access`, undefined, {
          headers: headers(token),
        })
      );
      return { url: data.url, expiresAt: data.expires_at };
    },

    async remove(id) {
      const data = await guarded((token) =>
        apiClient.del<DownloadResponse>(`/admin/document_downloads/${encodeURIComponent(id)}`, { headers: headers(token) })
      );
      return toDocumentDownload(data);
    },

    async retry(id, idempotencyKey) {
      const data = await guarded((token) =>
        apiClient.post<DownloadResponse>(`/admin/document_downloads/${encodeURIComponent(id)}/retry`, undefined, {
          headers: headers(token, { 'Idempotency-Key': idempotencyKey }),
        })
      );
      return toDocumentDownload(data);
    },

    async candidateArchive(candidateId) {
      const file = await guarded((token) =>
        apiClient.getBinaryFile(`/admin/candidates/${encodeURIComponent(candidateId)}/document_archive`, {
          headers: headers(token),
          timeoutMs: ARCHIVE_TIMEOUT_MS,
        })
      );
      return { blob: file.blob, filename: file.filename ?? 'documents.zip' };
    },
  };
}
