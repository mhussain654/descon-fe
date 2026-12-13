// Real AdminDocumentApprovalsClient (see ./types.ts for the endpoints). Goes
// through StaffAuthClient.authenticatedDataRequest, so a 422's message reaches
// the page. An approval carries the caller's Idempotency-Key.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { toBulkStageField, type RawBulkStageField } from '../adminBulkStageUpdates/realAdminBulkStageUpdatesClient';
import type { StageRef } from '../adminBulkStageUpdates/types';
import { toDocumentDownloadsError } from '../adminDocumentDownloads/realAdminDocumentDownloadsClient';
import { displayRegistrationNumber } from '../registrationNumber';
import { toStaffActorRef, type StaffActorRef } from '../staffActors/staffActor';
import type {
  AdminDocumentApprovalsClient,
  AdminDocumentApprovalsError,
  ApprovalBatch,
  ApprovalBatchStatus,
  ApprovalPreview,
  ReadyBankDetailStatus,
  ReadyCandidate,
  ReadyFilters,
} from './types';

type RawReference = { code?: string; name?: string | null } | null | undefined;

export interface ReadyCandidateResponse {
  id: string;
  full_name: string;
  registration_number?: number | string | null;
  campaign?: { id: string; name: string } | null;
  country: RawReference;
  craft: RawReference;
  current_stage: RawReference;
  checked_count: number;
  waiting_count: number;
  checked_by?: unknown[];
  ready_at: string;
  bank_detail_status: string;
}

export interface ApprovalPreviewResponse {
  ready_count: number;
  candidate_count: number;
  approvable_count: number;
  candidate_ids: string[];
  moves?: { country: RawReference; to_stage: RawReference; moves: boolean; candidate_count: number }[];
  skipped?: { reason: string; count: number }[];
  form?: { fields?: RawBulkStageField[] };
}

export interface ApprovalBatchResponse {
  id: string;
  status: string;
  candidate_count: number;
  approved_count: number;
  skipped_count: number;
  processed_count: number;
  items?: {
    candidate: { id: string; full_name: string };
    status: string;
    skip_reason?: string | null;
    stage?: RawReference;
  }[];
}

export interface RealAdminDocumentApprovalsClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  /** Read fresh on every call so a language switch is reflected immediately. */
  getLocale: () => 'en' | 'ur';
}

const BANK_DETAIL_STATUSES: ReadyBankDetailStatus[] = ['submitted', 'verified', 'rejected', 'missing'];
const BATCH_STATUSES: ApprovalBatchStatus[] = ['queued', 'running', 'completed'];

const reference = (raw: RawReference): StageRef => ({ code: raw?.code ?? '', name: raw?.name || raw?.code || '' });

function toReadyCandidate(data: ReadyCandidateResponse): ReadyCandidate {
  return {
    id: data.id,
    fullName: data.full_name,
    registrationNumber: displayRegistrationNumber(data.registration_number ?? null) || undefined,
    campaignName: data.campaign?.name,
    country: reference(data.country),
    craft: reference(data.craft),
    currentStage: reference(data.current_stage),
    checkedCount: data.checked_count,
    waitingCount: data.waiting_count,
    checkedBy: (data.checked_by ?? []).map(toStaffActorRef).filter((actor): actor is StaffActorRef => !!actor),
    readyAt: data.ready_at,
    bankDetailStatus: BANK_DETAIL_STATUSES.find((status) => status === data.bank_detail_status) ?? 'missing',
  };
}

function toPreview(data: ApprovalPreviewResponse): ApprovalPreview {
  return {
    readyCount: data.ready_count,
    candidateCount: data.candidate_count,
    approvableCount: data.approvable_count,
    candidateIds: data.candidate_ids ?? [],
    moves: (data.moves ?? []).map((move) => ({
      country: reference(move.country),
      toStage: reference(move.to_stage),
      moves: move.moves,
      candidateCount: move.candidate_count,
    })),
    skipped: data.skipped ?? [],
    fields: (data.form?.fields ?? []).map(toBulkStageField),
  };
}

function toBatch(data: ApprovalBatchResponse): ApprovalBatch {
  return {
    id: data.id,
    status: BATCH_STATUSES.find((status) => status === data.status) ?? 'queued',
    candidateCount: data.candidate_count,
    approvedCount: data.approved_count,
    skippedCount: data.skipped_count,
    processedCount: data.processed_count,
    items: (data.items ?? []).map((item) => ({
      candidate: { id: item.candidate.id, fullName: item.candidate.full_name },
      status: item.status === 'approved' || item.status === 'skipped' ? item.status : 'queued',
      skipReason: item.skip_reason || undefined,
      stage: item.stage?.code ? reference(item.stage) : undefined,
    })),
  };
}

/** The list's query string: the search, the filters and the page. */
export function readyCandidatesQuery(filters: ReadyFilters, page: number, size: number): string {
  const parts: [string, string | undefined][] = [
    ['search', filters.search?.trim() || undefined],
    ['filter[country_code]', filters.countryCode],
    ['filter[craft_code]', filters.craftCode],
    ['page[number]', String(page)],
    ['page[size]', String(size)],
  ];
  return parts.filter(([, value]) => value).map(([name, value]) => `${name}=${encodeURIComponent(value as string)}`).join('&');
}

function previewBody(filters: ReadyFilters) {
  return {
    document_approval: {
      ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      filter: {
        ...(filters.countryCode ? { country_code: filters.countryCode } : {}),
        ...(filters.craftCode ? { craft_code: filters.craftCode } : {}),
      },
    },
  };
}

/** The same mapping as the Download documents client: both are admin pages over StaffAuthClient. */
const toApprovalsError = (error: unknown): AdminDocumentApprovalsError => toDocumentDownloadsError(error);

export function createAdminDocumentApprovalsClient(options: RealAdminDocumentApprovalsClientOptions): AdminDocumentApprovalsClient {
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
      throw toApprovalsError(error);
    }
  }

  return {
    async listReady(filters, page, size) {
      const envelope = await guarded((token) =>
        apiClient.getWithMeta<ReadyCandidateResponse[]>(
          `/admin/document_approvals/candidates?${readyCandidatesQuery(filters, page, size)}`,
          { headers: headers(token) }
        )
      );
      const pagination = (envelope.meta as { pagination?: { page?: number; total_pages?: number; total_count?: number } } | undefined)
        ?.pagination;
      return {
        candidates: Array.isArray(envelope.data) ? envelope.data.map(toReadyCandidate) : [],
        page: pagination?.page ?? page,
        totalPages: Math.max(pagination?.total_pages ?? 1, 1),
        totalCount: pagination?.total_count ?? 0,
      };
    },

    async preview(filters) {
      return toPreview(
        await guarded((token) =>
          apiClient.post<ApprovalPreviewResponse>('/admin/document_approvals/preview', previewBody(filters), { headers: headers(token) })
        )
      );
    },

    async approve({ candidateIds, evidence }, idempotencyKey) {
      return toBatch(
        await guarded((token) =>
          apiClient.post<ApprovalBatchResponse>(
            '/admin/document_approvals',
            { document_approval: { candidate_ids: candidateIds, evidence } },
            { headers: headers(token, { 'Idempotency-Key': idempotencyKey }) }
          )
        )
      );
    },

    async getBatch(id) {
      return toBatch(
        await guarded((token) =>
          apiClient.get<ApprovalBatchResponse>(`/admin/document_approvals/${encodeURIComponent(id)}`, { headers: headers(token) })
        )
      );
    },
  };
}
