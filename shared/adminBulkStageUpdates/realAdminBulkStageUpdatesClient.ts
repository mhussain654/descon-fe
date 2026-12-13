// Real AdminBulkStageUpdatesClient (see ./types.ts for the endpoints). Goes
// through StaffAuthClient.authenticatedDataRequest, so a 422's message reaches
// the page. A move carries the caller's Idempotency-Key.
import type { ApiClient } from '../api-client';
import type { StaffAuthClient } from '../auth/staffTypes';
import { toDocumentDownloadsError } from '../adminDocumentDownloads/realAdminDocumentDownloadsClient';
import { displayRegistrationNumber } from '../registrationNumber';
import { toStaffActorRef } from '../staffActors/staffActor';
import type {
  AdminBulkStageUpdatesClient,
  AdminBulkStageUpdatesError,
  BulkFieldType,
  BulkStageCandidate,
  BulkStageChoice,
  BulkStageField,
  BulkStageFilters,
  BulkStagePreview,
  BulkStageUpdate,
  BulkStageUpdateStatus,
  NextStage,
  StageRef,
} from './types';

type RawStage = { code?: string; name?: string | null; action_type?: string; count?: number } | null | undefined;

export interface CandidateResponse {
  id: string;
  full_name: string;
  cnic: string;
  mobile_number?: string | null;
  passport_number?: string | null;
  registration_number?: number | string | null;
  current_stage: RawStage;
  craft?: RawStage;
  onboarding_fee?: { amount?: string; voucher_amount?: string; own_fee?: boolean };
  movable: boolean;
  hold_reason?: string | null;
}

export interface BatchResponse {
  id: string;
  status: string;
  created_by?: unknown;
  from_stage: RawStage;
  to_stage: RawStage;
  evidence?: Record<string, string> | null;
  note?: string | null;
  candidate_count: number;
  moved_count: number;
  skipped_count: number;
  processed_count: number;
  created_at: string;
  completed_at?: string | null;
  items?: {
    candidate: { id: string; full_name: string; cnic: string; registration_number?: number | string | null };
    status: string;
    skip_reason?: string | null;
    processed_at?: string | null;
  }[];
}

interface PreviewResponse {
  from_stage: RawStage;
  to_stage: RawStage;
  evidence?: Record<string, string>;
  candidate_count: number;
  movable_count: number;
  skipped?: { reason: string; count: number }[];
  stays_at_stage?: boolean;
  then_moves_to?: RawStage[];
  fee_voucher?: {
    candidate_count?: number;
    not_ready_count?: number;
    fee_amount: string;
    kuickpay_fee: string;
    voucher_amount: string;
    own_fee_candidates?: { id: string; full_name: string; voucher_amount: string }[];
  } | null;
}

export type RawBulkStageField = { name: string; type: string; required?: boolean; values?: string[]; default?: string };

interface CandidatesMeta {
  pagination?: { page?: number; total_pages?: number };
  from_stages?: RawStage[];
  from_stage?: RawStage;
  next_stages?: RawStage[];
  to_stage?: RawStage;
  totals?: { candidate_count?: number; movable_count?: number; held_count?: number };
  form?: { fields?: RawBulkStageField[] };
  limits?: { max_candidates?: number };
}

export interface RealAdminBulkStageUpdatesClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  /** Read fresh on every call so a language switch is reflected immediately. */
  getLocale: () => 'en' | 'ur';
}

export const MAX_CANDIDATES = 100;
const HISTORY_PAGE_SIZE = 20;
const FIELD_TYPES: BulkFieldType[] = ['string', 'iso_date', 'time', 'enum'];
const STATUSES: BulkStageUpdateStatus[] = ['queued', 'running', 'completed'];

const stage = (raw: RawStage): StageRef => ({ code: raw?.code ?? '', name: raw?.name || raw?.code || '' });
const optionalStage = (raw: RawStage) => (raw?.code ? stage(raw) : undefined);
const nextStage = (raw: RawStage): NextStage => ({ ...stage(raw), actionType: raw?.action_type ?? '', count: raw?.count ?? 0 });
const optional = (value?: string | null) => value || undefined;

export function toBulkStageField(raw: RawBulkStageField): BulkStageField {
  return {
    name: raw.name,
    type: FIELD_TYPES.includes(raw.type as BulkFieldType) ? (raw.type as BulkFieldType) : 'unknown',
    required: !!raw.required,
    values: Array.isArray(raw.values) ? raw.values : [],
    defaultValue: optional(raw.default),
  };
}

export function toCandidate(data: CandidateResponse): BulkStageCandidate {
  return {
    id: data.id,
    fullName: data.full_name,
    cnic: data.cnic,
    mobileNumber: optional(data.mobile_number),
    passportNumber: optional(data.passport_number),
    registrationNumber: displayRegistrationNumber(data.registration_number ?? null) || undefined,
    currentStage: stage(data.current_stage),
    craft: optionalStage(data.craft),
    onboardingFee: {
      amount: data.onboarding_fee?.amount ?? '0.00',
      voucherAmount: data.onboarding_fee?.voucher_amount ?? '0.00',
      ownFee: !!data.onboarding_fee?.own_fee,
    },
    movable: !!data.movable,
    holdReason: optional(data.hold_reason),
  };
}

export function toBulkStageUpdate(data: BatchResponse): BulkStageUpdate {
  return {
    id: data.id,
    status: STATUSES.includes(data.status as BulkStageUpdateStatus) ? (data.status as BulkStageUpdateStatus) : 'queued',
    createdBy: toStaffActorRef(data.created_by),
    fromStage: stage(data.from_stage),
    toStage: stage(data.to_stage),
    evidence: data.evidence ?? {},
    note: optional(data.note),
    candidateCount: data.candidate_count,
    movedCount: data.moved_count,
    skippedCount: data.skipped_count,
    processedCount: data.processed_count,
    createdAt: data.created_at,
    completedAt: optional(data.completed_at),
    items: data.items?.map((item) => ({
      candidate: {
        id: item.candidate.id,
        fullName: item.candidate.full_name,
        cnic: item.candidate.cnic,
        registrationNumber: displayRegistrationNumber(item.candidate.registration_number ?? null) || undefined,
      },
      status: item.status === 'moved' || item.status === 'skipped' ? item.status : 'queued',
      skipReason: optional(item.skip_reason),
      processedAt: optional(item.processed_at),
    })),
  };
}

function toPreview(data: PreviewResponse): BulkStagePreview {
  const voucher = data.fee_voucher;
  return {
    fromStage: stage(data.from_stage),
    toStage: { ...stage(data.to_stage), actionType: data.to_stage?.action_type },
    evidence: data.evidence ?? {},
    candidateCount: data.candidate_count,
    movableCount: data.movable_count,
    skipped: Array.isArray(data.skipped) ? data.skipped : [],
    staysAtStage: !!data.stays_at_stage,
    thenMovesTo: (data.then_moves_to ?? []).map(stage),
    feeVoucher: voucher
      ? {
          candidateCount: voucher.candidate_count ?? 0,
          notReadyCount: voucher.not_ready_count ?? 0,
          feeAmount: voucher.fee_amount,
          kuickpayFee: voucher.kuickpay_fee,
          voucherAmount: voucher.voucher_amount,
          ownFeeCandidates: (voucher.own_fee_candidates ?? []).map((candidate) => ({
            id: candidate.id,
            fullName: candidate.full_name,
            voucherAmount: candidate.voucher_amount,
          })),
        }
      : undefined,
  };
}

/** The list's query string: the stage, the next stage, the craft and the search. */
export function candidatesQuery(filters: BulkStageFilters, page: number): string {
  const parts: [string, string | undefined][] = [
    ['stage_code', filters.stageCode],
    ['to_stage_code', filters.stageCode ? filters.toStageCode : undefined],
    ['filter[craft_code]', filters.craftCode],
    ['search', filters.search?.trim() || undefined],
  ];
  const query = parts.filter(([, value]) => value).map(([name, value]) => `${name}=${encodeURIComponent(value as string)}`);
  if (filters.stageCode && filters.toStageCode) query.push(`page[number]=${page}`, `page[size]=${MAX_CANDIDATES}`);
  return query.join('&');
}

function choiceBody(choice: BulkStageChoice) {
  return {
    bulk_stage_update: {
      from_stage_code: choice.fromStageCode,
      to_stage_code: choice.toStageCode,
      candidate_ids: choice.candidateIds,
      evidence: choice.evidence,
      ...(choice.note?.trim() ? { note: choice.note.trim() } : {}),
    },
  };
}

/** The same mapping as the Download documents client: both are admin pages over StaffAuthClient. */
export const toBulkStageUpdatesError = (error: unknown): AdminBulkStageUpdatesError => toDocumentDownloadsError(error);

export function createAdminBulkStageUpdatesClient(options: RealAdminBulkStageUpdatesClientOptions): AdminBulkStageUpdatesClient {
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
      throw toBulkStageUpdatesError(error);
    }
  }

  return {
    async listCandidates(filters, page) {
      const query = candidatesQuery(filters, page);
      const envelope = await guarded((token) =>
        apiClient.getWithMeta<CandidateResponse[]>(`/admin/bulk_stage_updates/candidates${query ? `?${query}` : ''}`, {
          headers: headers(token),
        })
      );
      const meta = (envelope.meta ?? {}) as CandidatesMeta;
      return {
        fromStages: (meta.from_stages ?? []).map(stage),
        fromStage: optionalStage(meta.from_stage),
        nextStages: (meta.next_stages ?? []).map(nextStage),
        toStage: optionalStage(meta.to_stage),
        candidates: Array.isArray(envelope.data) ? envelope.data.map(toCandidate) : [],
        page: meta.pagination?.page ?? page,
        totalPages: Math.max(meta.pagination?.total_pages ?? 1, 1),
        totals: {
          candidateCount: meta.totals?.candidate_count ?? 0,
          movableCount: meta.totals?.movable_count ?? 0,
          heldCount: meta.totals?.held_count ?? 0,
        },
        fields: (meta.form?.fields ?? []).map(toBulkStageField),
        maxCandidates: meta.limits?.max_candidates ?? MAX_CANDIDATES,
      };
    },

    async preview(choice) {
      return toPreview(
        await guarded((token) =>
          apiClient.post<PreviewResponse>('/admin/bulk_stage_updates/preview', choiceBody(choice), { headers: headers(token) })
        )
      );
    },

    async create(choice, idempotencyKey) {
      return toBulkStageUpdate(
        await guarded((token) =>
          apiClient.post<BatchResponse>('/admin/bulk_stage_updates', choiceBody(choice), {
            headers: headers(token, { 'Idempotency-Key': idempotencyKey }),
          })
        )
      );
    },

    async list(page) {
      const envelope = await guarded((token) =>
        apiClient.getWithMeta<BatchResponse[]>(`/admin/bulk_stage_updates?page[number]=${page}&page[size]=${HISTORY_PAGE_SIZE}`, {
          headers: headers(token),
        })
      );
      const pagination = ((envelope.meta ?? {}) as CandidatesMeta).pagination;
      return {
        updates: Array.isArray(envelope.data) ? envelope.data.map(toBulkStageUpdate) : [],
        page: pagination?.page ?? page,
        totalPages: Math.max(pagination?.total_pages ?? 1, 1),
      };
    },

    async get(id) {
      return toBulkStageUpdate(
        await guarded((token) =>
          apiClient.get<BatchResponse>(`/admin/bulk_stage_updates/${encodeURIComponent(id)}`, { headers: headers(token) })
        )
      );
    },
  };
}
