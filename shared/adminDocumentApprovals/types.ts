// The Ready for approval tab of Document reviews, for staff who approve
// documents while two-step approval is on:
//   GET  /admin/document_approvals/candidates   the list, longest waiting first
//   POST /admin/document_approvals/preview      what the confirm pop-up says
//   POST /admin/document_approvals              approve them (Idempotency-Key, 202)
//   GET  /admin/document_approvals/{id}         progress and each result
// Web-only admin workflow.
import type { BulkStageField, StageRef } from '../adminBulkStageUpdates/types';
import type { StaffActorRef } from '../staffActors/staffActor';

export interface ReadyFilters {
  search?: string;
  countryCode?: string;
  craftCode?: string;
}

export type ReadyBankDetailStatus = 'submitted' | 'verified' | 'rejected' | 'missing';

export interface ReadyCandidate {
  id: string;
  fullName: string;
  registrationNumber?: string;
  campaignName?: string;
  country: StageRef;
  craft: StageRef;
  currentStage: StageRef;
  /** Required documents, all of them marked ready or approved. */
  checkedCount: number;
  /** Those still waiting for the approver. */
  waitingCount: number;
  checkedBy: StaffActorRef[];
  readyAt: string;
  bankDetailStatus: ReadyBankDetailStatus;
}

export interface ReadyCandidatePage {
  candidates: ReadyCandidate[];
  page: number;
  totalPages: number;
  totalCount: number;
}

export interface ApprovalSkip {
  reason: string;
  count: number;
}

export interface ApprovalMove {
  country: StageRef;
  toStage: StageRef;
  /** False: they are already past the document stages and stay at that stage. */
  moves: boolean;
  candidateCount: number;
}

export interface ApprovalPreview {
  /** Everyone ready under the filters; more than `candidateCount` when the list is longer than one go takes. */
  readyCount: number;
  candidateCount: number;
  approvableCount: number;
  /** Sent back on confirm, so exactly the candidates shown are approved. */
  candidateIds: string[];
  moves: ApprovalMove[];
  skipped: ApprovalSkip[];
  fields: BulkStageField[];
}

export type ApprovalBatchStatus = 'queued' | 'running' | 'completed';

export interface ApprovalBatchItem {
  candidate: { id: string; fullName: string };
  status: 'queued' | 'approved' | 'skipped';
  skipReason?: string;
  stage?: StageRef;
}

export interface ApprovalBatch {
  id: string;
  status: ApprovalBatchStatus;
  candidateCount: number;
  approvedCount: number;
  skippedCount: number;
  processedCount: number;
  items: ApprovalBatchItem[];
}

export interface ApproveReadyInput {
  candidateIds: string[];
  evidence: Record<string, string>;
}

export type AdminDocumentApprovalsErrorCode =
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'VALIDATION_FAILED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminDocumentApprovalsError {
  code: AdminDocumentApprovalsErrorCode;
  message?: string;
}

export interface AdminDocumentApprovalsClient {
  listReady(filters: ReadyFilters, page: number, size: number): Promise<ReadyCandidatePage>;
  preview(filters: ReadyFilters): Promise<ApprovalPreview>;
  approve(input: ApproveReadyInput, idempotencyKey: string): Promise<ApprovalBatch>;
  getBatch(id: string): Promise<ApprovalBatch>;
}
