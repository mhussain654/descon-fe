// The admin Bulk stage update page (`view_bulk_stage_updates` to see the
// history, `bulk_update_workflow_stage` to move; developers by default).
// Staff pick a stage, the next stage, then move up to 100 candidates at once:
//   GET  /admin/bulk_stage_updates/candidates   the stages, the list and the form
//   POST /admin/bulk_stage_updates/preview      what the confirm popup says
//   POST /admin/bulk_stage_updates              the move (Idempotency-Key, 202)
//   GET  /admin/bulk_stage_updates[/{id}]       the history and one move's results
// Web-only admin workflow.
import type { StaffActorRef } from '../staffActors/staffActor';

export interface StageRef {
  code: string;
  name: string;
}

/** A stage the candidates at the picked stage go to next, and how many go there. */
export interface NextStage extends StageRef {
  actionType: string;
  count: number;
}

export type BulkFieldType = 'string' | 'iso_date' | 'time' | 'enum' | 'unknown';

/** One value the move sets for everyone, with the server's default (e.g. today, or the default medical centre). */
export interface BulkStageField {
  name: string;
  type: BulkFieldType;
  required: boolean;
  values: string[];
  defaultValue?: string;
}

export interface OnboardingFee {
  amount: string;
  voucherAmount: string;
  /** This candidate has a fee of their own, not the default. */
  ownFee: boolean;
}

export interface BulkStageCandidate {
  id: string;
  fullName: string;
  cnic: string;
  mobileNumber?: string;
  passportNumber?: string;
  registrationNumber?: string;
  currentStage: StageRef;
  craft?: StageRef;
  onboardingFee: OnboardingFee;
  movable: boolean;
  /** Why a held candidate cannot move yet (e.g. `flight_not_departed`). */
  holdReason?: string;
}

export interface BulkStageFilters {
  stageCode?: string;
  toStageCode?: string;
  craftCode?: string;
  search?: string;
}

export interface BulkStageCandidatePage {
  fromStages: StageRef[];
  fromStage?: StageRef;
  nextStages: NextStage[];
  toStage?: StageRef;
  candidates: BulkStageCandidate[];
  page: number;
  totalPages: number;
  totals: { candidateCount: number; movableCount: number; heldCount: number };
  fields: BulkStageField[];
  maxCandidates: number;
}

export interface BulkStageChoice {
  fromStageCode: string;
  toStageCode: string;
  candidateIds: string[];
  evidence: Record<string, string>;
  note?: string;
}

export interface BulkStagePreview {
  fromStage: StageRef;
  toStage: StageRef & { actionType?: string };
  evidence: Record<string, string>;
  candidateCount: number;
  movableCount: number;
  skipped: { reason: string; count: number }[];
  /** The outcome keeps them at the stage (e.g. medically unfit). */
  staysAtStage: boolean;
  /** Stages they go on to at once, e.g. the fee stage after Fit. */
  thenMovesTo: StageRef[];
  /** Whenever the fee stage follows the stage they enter. */
  feeVoucher?: {
    /** Moved on to the fee stage and sent a voucher: documents and bank account verified. */
    candidateCount: number;
    /** Stay at the stage they enter until their documents are verified. */
    notReadyCount: number;
    feeAmount: string;
    kuickpayFee: string;
    voucherAmount: string;
    ownFeeCandidates: { id: string; fullName: string; voucherAmount: string }[];
  };
}

export type BulkStageUpdateStatus = 'queued' | 'running' | 'completed';
export type BulkStageItemStatus = 'queued' | 'moved' | 'skipped';

export interface BulkStageUpdateItem {
  candidate: { id: string; fullName: string; cnic: string; registrationNumber?: string };
  status: BulkStageItemStatus;
  skipReason?: string;
  processedAt?: string;
}

export interface BulkStageUpdate {
  id: string;
  status: BulkStageUpdateStatus;
  createdBy?: StaffActorRef;
  fromStage: StageRef;
  toStage: StageRef;
  evidence: Record<string, string>;
  note?: string;
  candidateCount: number;
  movedCount: number;
  skippedCount: number;
  processedCount: number;
  createdAt: string;
  completedAt?: string;
  items?: BulkStageUpdateItem[];
}

export interface BulkStageUpdatePage {
  updates: BulkStageUpdate[];
  page: number;
  totalPages: number;
}

export type AdminBulkStageUpdatesErrorCode =
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'VALIDATION_FAILED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminBulkStageUpdatesError {
  code: AdminBulkStageUpdatesErrorCode;
  message?: string;
}

export interface AdminBulkStageUpdatesClient {
  listCandidates(filters: BulkStageFilters, page: number): Promise<BulkStageCandidatePage>;
  preview(choice: BulkStageChoice): Promise<BulkStagePreview>;
  create(choice: BulkStageChoice, idempotencyKey: string): Promise<BulkStageUpdate>;
  list(page: number): Promise<BulkStageUpdatePage>;
  get(id: string): Promise<BulkStageUpdate>;
}
