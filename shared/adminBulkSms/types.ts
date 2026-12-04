// Admin bulk SMS (developers only), wired to the backend documented in
// descon-be's openapi.yaml:
//   GET      /api/v1/admin/bulk_sms/templates
//   GET      /api/v1/admin/bulk_sms/candidates
//   GET/POST /api/v1/admin/bulk_sms, GET /api/v1/admin/bulk_sms/{id}
//
// A developer picks a send.pk message and any filters (stage included, each
// optional), sees which candidates were already sent it, and starts a batch for
// the next few (at most the batch limit): first SMS, or sent again to those last
// sent it before a chosen day. The backend sends them one by one, a few seconds
// apart, since send.pk has no bulk API. Web-only (AGENTS.md: "administrative
// workflows remain web-focused").

import type { RegisteredDateRange } from '../adminCandidates/registeredDates';
import type { SmsDeliveryStatus, SmsLocale } from '../adminCandidateSms/types';
import type { StaffActorRef } from '../staffActors/staffActor';

/** One message a bulk SMS can send. */
export interface BulkSmsTemplate {
  messageCode: string;
  /** A developer-added message's own name; built-in ones are named by the app. */
  name?: string;
  /** The languages it has a send.pk template for. */
  locales: SmsLocale[];
  /** The values the system fills in: none, `name`, or `name` and `country`. */
  variables: string[];
}

export type BulkSmsState = 'not_sent' | 'queued' | 'sent';
export type BulkSmsSentFilter = 'not_sent' | 'sent' | 'all';

export interface BulkSmsCandidateRow {
  id: string;
  fullName: string;
  /** The registration (file) number as text; empty until staff add it. */
  registrationNumber?: string;
  mobileNumberMasked: string;
  smsState: BulkSmsState;
  lastSms?: { status: SmsDeliveryStatus; createdAt: string; sentAt?: string };
}

export interface BulkSmsSummary {
  /** Everyone matching the filters who is active. */
  matching: number;
  sent: number;
  /** Who the next batches would send to in the chosen mode. */
  remaining: number;
}

export interface BulkSmsPagination {
  page: number;
  perPage: number;
  totalCount: number;
  totalPages: number;
}

export interface BulkSmsCandidatesQuery extends RegisteredDateRange {
  messageCode: string;
  /** Blank for every stage. */
  stageCode?: string;
  countryCode?: string;
  search?: string;
  sent: BulkSmsSentFilter;
  /** With `sent` or `all`: those last sent it before this day (YYYY-MM-DD) are due again. */
  sentBefore?: string;
  page: number;
  pageSize: number;
}

export interface BulkSmsCandidatesResult {
  candidates: BulkSmsCandidateRow[];
  pagination: BulkSmsPagination;
  summary: BulkSmsSummary;
  /** The most candidates one batch may send to (the backend enforces it). */
  batchLimit: number;
  /** How many SMS go out a minute. */
  perMinute: number;
}

export interface BulkSmsSelection extends RegisteredDateRange {
  messageCode: string;
  stageCode?: string;
  sent?: BulkSmsSentFilter;
  sentBefore?: string;
  limit: number;
  countryCode?: string;
  search?: string;
}

export interface StartBulkSmsInput extends BulkSmsSelection {
  idempotencyKey: string;
}

export interface BulkSmsBatchItem {
  id: string;
  candidate: { id: string; fullName: string; mobileNumberMasked: string };
  status: SmsDeliveryStatus;
  /** Why it was not sent, e.g. `candidate_inactive` or a send.pk error. */
  errorCode?: string;
  locale: SmsLocale;
  sentAt?: string;
}

export interface BulkSmsBatch {
  id: string;
  messageCode: string;
  /** A developer-added message's name when the batch started. */
  messageName?: string;
  /** Null when the batch covered every stage. */
  workflowStageCode: string | null;
  filters: Record<string, string>;
  requestedLimit: number;
  selectedCount: number;
  counts: Record<SmsDeliveryStatus, number>;
  sendIntervalSeconds: number;
  /** When the batch's last SMS is due. */
  sendsUntil: string;
  createdBy: StaffActorRef;
  createdAt: string;
  /** Only present on a single batch's detail, not in the recent-batches list. */
  items?: BulkSmsBatchItem[];
}

export type AdminBulkSmsErrorCode =
  | 'VALIDATION_FAILED'
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'NOT_FOUND'
  | 'NOTHING_TO_SEND'
  | 'IDEMPOTENCY_CONFLICT'
  | 'MISSING_IDEMPOTENCY_KEY'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminBulkSmsError {
  code: AdminBulkSmsErrorCode;
  /** Already-localized server message, when the backend provided one. */
  message?: string;
  field?: string;
}

export interface AdminBulkSmsClient {
  listTemplates(): Promise<BulkSmsTemplate[]>;
  /** GET /api/v1/admin/bulk_sms/export -- every candidate the filters list, as a CSV file. */
  exportCandidates(query: Omit<BulkSmsCandidatesQuery, 'page' | 'pageSize'>): Promise<{ blob: Blob; filename: string }>;
  listCandidates(query: BulkSmsCandidatesQuery): Promise<BulkSmsCandidatesResult>;
  startBatch(input: StartBulkSmsInput): Promise<BulkSmsBatch>;
  listBatches(): Promise<BulkSmsBatch[]>;
  getBatch(id: string): Promise<BulkSmsBatch>;
}
