// Admin audit explorer types (MPS-F803), wired to the real backend
// documented in descon-be's openapi.yaml:
//   GET /api/v1/admin/audit_events
//
// Read-only by design -- there is no show, create, update, or destroy
// endpoint, matching the backend's own "audit records can never be edited
// through the API" guarantee. This client therefore only ever lists.
//
// Web-only (AGENTS.md: "administrative workflows remain web-focused").
import type { StaffActorRef } from '../staffActors/staffActor';

/** Who did it: role and name (Users::ActorReference). */
export type AuditEventActorRef = StaffActorRef;

/**
 * One row in the audit trail. `metadata` is what the originating
 * *AuditRecorder wrote, filtered server-side (Admin::AuditEventMetadataSanitizer):
 * public ids, codes and counts, plus what an edit changed (`changes`,
 * `before`/`after`, with identity numbers masked).
 */
export interface AuditEvent {
  id: number;
  actor?: AuditEventActorRef;
  actionCode: string;
  entityType: string;
  entityId: number;
  candidateId?: string;
  /** The candidate's name, when the event is about a candidate. */
  candidateName?: string;
  reasonCode?: string;
  note?: string;
  requestId?: string;
  occurredAt: string;
  metadata: Record<string, unknown>;
}

/**
 * Server-side list filters for GET /api/v1/admin/audit_events
 * (Admin::AuditEvents::IndexQuery). `actor`/`candidate` are public ids;
 * `action`/`entityType` accept a comma-separated list, matching the
 * backend's own `code_list` parsing exactly.
 */
export interface AuditEventListFilters {
  actor?: string;
  action?: string;
  entityType?: string;
  candidate?: string;
  /** ISO 8601 date (not datetime). */
  occurredFrom?: string;
  occurredTo?: string;
}

/** Matches Admin::AuditEvents::IndexQuery::ALLOWED_SORTS, `-` prefix for descending. Defaults to `-occurred_at` server-side when omitted. */
export type AuditEventListSort = 'occurred_at' | '-occurred_at';

export interface AuditEventListPage {
  number?: number;
  size?: number;
}

export interface AuditEventListPagination {
  page: number;
  perPage: number;
  totalCount: number;
  totalPages: number;
}

/** Top observed entity-type counts, descending -- not zero-filled (entity_type has no fixed enum). Scoped by every active filter except `entity_type`. */
export interface AuditEventEntityTypeSummaryRow {
  code: string;
  count: number;
}

export interface AuditEventListResult {
  items: AuditEvent[];
  pagination: AuditEventListPagination;
  appliedFilters: Record<string, string>;
  summary: AuditEventEntityTypeSummaryRow[];
}

export type AuditEventErrorCode =
  /** 400 -- an unsupported filter, sort, or malformed date/pagination parameter (a frontend contract-drift bug, not a user-facing scenario the UI should ever trigger by hand, since every filter here is free text the backend itself validates). */
  | 'BAD_REQUEST'
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AuditEventError {
  code: AuditEventErrorCode;
  /** Already-localized server message, when the backend provided one. */
  message?: string;
  field?: string;
  retryAfterSeconds?: number;
}

export interface AdminAuditEventsClient {
  listAuditEvents(filters: AuditEventListFilters, sort: AuditEventListSort | undefined, page: AuditEventListPage): Promise<AuditEventListResult>;
}
