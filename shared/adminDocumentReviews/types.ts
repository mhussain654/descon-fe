// Types for the admin/HR document-review workspace (MPS-F402), matching
// descon-be's merged admin-review contract field-for-field (camelCased) --
// see app/serializers/admin/*.rb and app/controllers/api/v1/admin/*.rb in
// descon-be. Do not add a field here that the backend doesn't actually
// return; do not guess from the prototype.

import type { StaffRole } from '../auth/staffTypes';
import type { CandidateDocumentFile } from '../candidateDocuments/types';

/** The four review states the backend can report today (Admin::DocumentReviewQueueParams::REVIEW_STATES). */
import type { RegisteredDateRange } from '../adminCandidates/registeredDates';

export type ReviewState = 'pending_review' | 'partially_reviewed' | 'changes_required' | 'verified';

/** Adds 'unknown' for a future backend state this build doesn't recognize yet -- never rendered as the raw code. */
export type ReviewDisplayState = ReviewState | 'unknown';

/** Per-document status (CandidateDocument::API_STATUS_MAP). Distinct from the submission-level ReviewState above. */
export type DocumentStatus = 'uploaded' | 'pending_review' | 'verified' | 'rejected';

export type DocumentDisplayStatus = DocumentStatus | 'unknown';

export interface ReferenceCode {
  code: string;
  name: string;
}

export interface ReviewSummary {
  pendingReview: number;
  verified: number;
  rejected: number;
  /** Marked ready for approval and not decided yet (also counted in pendingReview). */
  checked: number;
  requiredTotal: number;
  reviewState: ReviewDisplayState;
}

export interface QueueCandidate {
  id: string;
  fullName: string;
}

export interface QueueAssignment {
  id: string;
  /** The registration (file) number as text; empty until staff add it. */
  registrationNumber: string;
  country: ReferenceCode;
  project: ReferenceCode;
  craft: ReferenceCode;
}

export interface DocumentReviewQueueItem {
  id: string;
  candidate: QueueCandidate;
  assignment: QueueAssignment;
  submittedAt: string;
  review: ReviewSummary;
}

/** Known staff role codes (User::STAFF_ROLE_CODES). 'unknown' is the safe fallback for a future role this build doesn't recognize yet -- never rendered as a raw code. */
export type ReviewerRole = StaffRole;
export type ReviewerDisplayRole = ReviewerRole | 'unknown';

/** Who approved or rejected a document: their role (translated client-side) and name (null for an account nobody has named yet). Never their email. */
export interface ReviewerInfo {
  id: string;
  role: ReviewerDisplayRole;
  name: string | null;
}

export interface SubmissionDocument {
  id: string;
  requirementCode: string;
  required: boolean;
  name: string;
  /** Deprecated single-file fields describing the representative file -- prefer `files`. */
  fileName: string;
  contentType: string;
  fileSize: number;
  /** The whole file set reviewed together (e.g. CNIC front and back), in upload order. */
  files: CandidateDocumentFile[];
  uploadedAt: string;
  status: DocumentDisplayStatus;
  verifiedAt?: string;
  rejectionReason?: string;
  /** The system rejected it as not looking like a CNIC/passport (no reviewer); staff may still approve it. */
  rejectedAutomatically: boolean;
  /** Present once the document has been reviewed (verified or rejected). */
  reviewer?: ReviewerInfo;
  /** Two-step approval: when and by whom it was marked ready for approval. */
  checkedAt?: string;
  checkedBy?: ReviewerInfo;
  /** Present for police_character (PCC) documents, and for an OCR-supported document type (MPS-404) once HR has confirmed a value through the verify action. */
  issuedOn?: string;
  expiresOn?: string;
  /** PCC-only -- passport/CNIC expiry has no tracked compliance concept the way PCC's does. */
  complianceStatus?: 'current' | 'near_expiry' | 'expired';
}

export interface DocumentSubmissionDetail {
  id: string;
  candidate: QueueCandidate;
  assignment: QueueAssignment;
  submittedAt: string;
  review: ReviewSummary;
  documents: SubmissionDocument[];
}

export interface QueuePagination {
  page: number;
  perPage: number;
  totalCount: number;
  totalPages: number;
}

/** Distinct-candidate counts per review bucket, scoped by every active filter except `status` -- present on every queue result (ticket: "Staff compliance summary" / "Counts that reconcile with the review queue"). */
export interface DocumentReviewQueueSummary {
  pendingReview: number;
  partiallyReviewed: number;
  verified: number;
  rejected: number;
  expiredPcc: number;
  nearExpiryPcc: number;
  /** Candidates with a document nobody has marked ready for approval yet. */
  awaitingCheck: number;
}

export interface DocumentReviewQueueResult {
  items: DocumentReviewQueueItem[];
  pagination: QueuePagination;
  summary: DocumentReviewQueueSummary;
}

/**
 * `'rejected'`, `'expired_pcc'`, and `'near_expiry_pcc'` are filter-only
 * values -- they narrow the queue but never appear as a `ReviewState` on a
 * returned item's `review.reviewState` (rejected items report
 * `'changes_required'` there; PCC-expiry state is a separate document-level
 * concept from review state).
 */
export type QueueStatusFilter = ReviewState | 'rejected' | 'expired_pcc' | 'near_expiry_pcc' | 'awaiting_check';

/** By submission time: oldest first (the backend default, so whoever has waited longest is reviewed first) or newest first. */
export type DocumentReviewQueueSort = 'submitted_at' | '-submitted_at';

/** Also narrows by the candidate's registered (import batch) date range. */
export interface DocumentReviewQueueFilters extends RegisteredDateRange {
  /** Omit to use the backend's own default (`pending_review, partially_reviewed`) -- never invent a different client-side default. */
  status?: QueueStatusFilter[];
  /** ISO 8601 datetime (not just a date) -- the backend parses with `Time.iso8601`. */
  submittedFrom?: string;
  submittedTo?: string;
  candidatePublicId?: string;
  projectCode?: string;
  countryCode?: string;
  /** Omit for the backend default, oldest submission first. */
  sort?: DocumentReviewQueueSort;
}

export interface DocumentReviewQueuePage {
  number?: number;
  size?: number;
}

/** A short-lived, single-use credential for previewing one document. Never persist beyond the current preview session (see the ticket's "Secure document access" rules). */
export interface DocumentAccess {
  documentId: string;
  /** The file this credential serves. */
  fileId: string;
  url: string;
  /** ISO 8601 timestamp; the caller must request a fresh access after this passes. */
  expiresAt: string;
}

export interface ReviewDecisionResult {
  document: SubmissionDocument;
  submission: {
    id: string;
    review: ReviewSummary;
  };
}

/** Optional HR-confirmed/corrected dates for an OCR-supported document type (MPS-404) -- ignored by the backend for every other document type. */
export interface VerifyDocumentDates {
  issuedOn?: string;
  expiresOn?: string;
}

export type DocumentExtractionStatus = 'not_started' | 'pending' | 'succeeded' | 'failed';

/** The latest OCR extraction attempt for a document (MPS-404) -- feeds the verify dialog's pre-filled, always-editable issue/expiry inputs. Never applied automatically; HR always confirms via verifyDocument. */
export interface DocumentExtraction {
  status: DocumentExtractionStatus;
  issuedOn?: string;
  expiresOn?: string;
  confidenceIssuedOn?: number;
  confidenceExpiresOn?: number;
  errorMessage?: string;
  extractedAt?: string;
}

export type AdminDocumentReviewErrorCode =
  | 'MISSING_IDEMPOTENCY_KEY'
  | 'INVALID_IDEMPOTENCY_KEY'
  | 'REVIEW_NOT_ALLOWED'
  | 'DOCUMENT_SUBMISSION_NOT_FOUND'
  | 'CANDIDATE_DOCUMENT_NOT_FOUND'
  | 'DOCUMENT_ACCESS_FORBIDDEN'
  | 'DOCUMENT_ATTACHMENT_MISSING'
  | 'DOCUMENT_NOT_PENDING_REVIEW'
  | 'DOCUMENT_ALREADY_REVIEWED'
  | 'DOCUMENT_ALREADY_CHECKED'
  | 'REJECTION_REASON_REQUIRED'
  | 'REJECTION_REASON_INVALID'
  | 'IDEMPOTENCY_CONFLICT'
  | 'IDEMPOTENCY_IN_PROGRESS'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminDocumentReviewError {
  code: AdminDocumentReviewErrorCode;
  message?: string;
  field?: string;
  retryAfterSeconds?: number;
}

export interface AdminDocumentReviewsClient {
  getQueue(filters: DocumentReviewQueueFilters, page: DocumentReviewQueuePage): Promise<DocumentReviewQueueResult>;
  /** GET /api/v1/admin/document_submissions/export -- every submission matching the filters, as a CSV file. */
  exportQueue(filters: DocumentReviewQueueFilters): Promise<{ blob: Blob; filename: string }>;
  getSubmission(submissionId: string): Promise<DocumentSubmissionDetail>;
  /** `fileId` picks one file of a multi-file document; without it the backend serves the representative file. */
  requestDocumentAccess(documentId: string, fileId?: string): Promise<DocumentAccess>;
  verifyDocument(documentId: string, idempotencyKey: string, dates?: VerifyDocumentDates): Promise<ReviewDecisionResult>;
  /** Two-step approval: marks the document ready for approval. */
  checkDocument(documentId: string, idempotencyKey: string, dates?: VerifyDocumentDates): Promise<ReviewDecisionResult>;
  rejectDocument(documentId: string, reason: string, idempotencyKey: string): Promise<ReviewDecisionResult>;
  getExtraction(documentId: string): Promise<DocumentExtraction>;
}
