// Admin candidate creation, detail and profile-editing types (MPS-F301). The
// client interface any implementation (real today -- backend PR
// feat/mps-f301-admin-candidate-creation-profile-editing -- must satisfy),
// mirroring the shared/adminWorkflow/types.ts pattern.

import type { MobilizationFilters, MobilizationListResult, MobilizationPage, MobilizationSort } from './mobilizations';
import type { RegisteredDateRange } from './registeredDates';
import type { SmsSender } from '../adminCandidateSms/types';

export interface ReferenceDataItem {
  code: string;
  /** Localized per the caller's current language. */
  name: string;
}

export interface AdminCandidateAssignmentSummary {
  id: string;
  /** The client's registration (file) number, unique across the organisation; null until staff add it. */
  registrationNumber: number | null;
  country: ReferenceDataItem;
  project: ReferenceDataItem;
  craft: ReferenceDataItem;
  currentWorkflowStage: { code: string; name: string };
  createdAt: string;
  /** The campaign; null for an assignment made before campaigns existed. */
  campaign: AdminCampaignRef | null;
}

export interface AdminCampaignRef {
  id: string;
  code: string;
  name: string;
  kind: 'regular' | 'test';
}

/**
 * Next-of-kin fields are all-or-nothing on the backend (Candidate model:
 * `validate :next_of_kin_fields_are_complete`, MPS-F301 next-of-kin
 * completion) -- either every one of the four is present, or none of them
 * is. A candidate with no next-of-kin recorded legitimately has all four
 * null; the fields are staff-facing only, unmasked, same trust level as
 * the candidate's own CNIC on this screen.
 */
export interface NextOfKinDetail {
  name: string | null;
  relationship: string | null;
  mobileNumber: string | null;
  cnic: string | null;
}

export type AdminCandidateProfilePhotoStatus = 'pending' | 'approved' | 'rejected';

/** The candidate's profile photo and staff's decision on it. A rejected photo is removed, so `url` is null. */
export interface AdminCandidateProfilePhoto {
  status: AdminCandidateProfilePhotoStatus | null;
  /** Short-lived, signed relative path; null when there is no photo. */
  url: string | null;
  reviewedAt: string | null;
}

export interface AdminCandidateDetail {
  id: string;
  fullName: string;
  /** Unmasked -- staff with view_candidates/manage_candidates are trusted with the real value, unlike the candidate's own masked self-service profile. */
  cnic: string;
  mobileNumber: string;
  /** Added by the candidate in the app's Profile tab; null until then. Staff use it for mailing. */
  email: string | null;
  passportNumber: string | null;
  nextOfKin: NextOfKinDetail;
  preferredLocale: 'en' | 'ur';
  candidateStatus: string;
  active: boolean;
  createdAt: string;
  /** The more recent of the candidate's and its assignment's own updated_at. Echo back as `expectedUpdatedAt` on a subsequent update to guard against overwriting a concurrent edit. */
  updatedAt: string | null;
  assignment: AdminCandidateAssignmentSummary | null;
  /** Only on the single-candidate view (getCandidate); null in the list. */
  profilePhoto: AdminCandidateProfilePhoto | null;
}

/** Send all four fields together, or none -- matches the backend's all-or-nothing validation. Sending all four as empty strings intentionally clears a previously recorded next-of-kin (the backend accepts an all-blank group as "clear", not as an incomplete one). */
export interface NextOfKinInput {
  name: string;
  relationship: string;
  mobileNumber: string;
  cnic: string;
}

export interface CreateCandidateInput {
  fullName: string;
  cnic: string;
  /** Stored as the candidate's own CNIC/OTP login mobile number. */
  mobileNumber: string;
  passportNumber?: string;
  /** Omit entirely to leave next-of-kin blank -- never send a partially-filled group. */
  nextOfKin?: NextOfKinInput;
  preferredLocale: 'en' | 'ur';
  countryCode: string;
  projectCode: string;
  craftCode: string;
  /** Optional whole number, unique across the organisation; empty for none. */
  registrationNumber: string;
  /** Required: the campaign the candidate goes into (its country must match). */
  campaignId: string;
  idempotencyKey: string;
}

/**
 * Every field but `candidateId` is optional -- only fields actually being
 * changed should be set, since the real client only sends the keys present
 * on this object (never defaulting an omitted field to null/blank). `cnic`
 * (the candidate's login identifier) is accepted only from staff with the
 * developer-only `edit_candidate_cnic` permission.
 * `registrationNumber` can be changed at any stage. `countryCode`/`projectCode`/`craftCode` are only
 * accepted by the backend while the candidate's assignment has not moved
 * past `documents_pending` -- submitting them later surfaces
 * ASSIGNMENT_FIELD_LOCKED.
 */
export interface UpdateCandidateInput {
  candidateId: string;
  /** Corrects the CNIC (`00000-0000000-0`); needs `edit_candidate_cnic`. */
  cnic?: string;
  fullName?: string;
  mobileNumber?: string;
  /** Send an empty string to clear the candidate's email. */
  email?: string;
  /** Send an empty string to clear a previously recorded passport number. */
  passportNumber?: string;
  /** Omit to leave next-of-kin completely untouched (an existing group is preserved, never silently cleared). Send all four fields as empty strings to intentionally clear it. */
  nextOfKin?: NextOfKinInput;
  preferredLocale?: 'en' | 'ur';
  countryCode?: string;
  projectCode?: string;
  craftCode?: string;
  /** Moves the candidate to another campaign (same lock as country/project/craft; countries must match). */
  campaignId?: string;
  /** Sets or changes the registration (file) number at any stage; an empty string clears it. */
  registrationNumber?: string;
  /** Echo the detail response's own `updatedAt` to guard against overwriting a concurrent change. */
  expectedUpdatedAt?: string;
}

/**
 * Stable, platform-agnostic failure buckets, mirroring
 * shared/adminWorkflow/types.ts's AdminWorkflowErrorCode conventions.
 */
export type AdminCandidateErrorCode =
  | 'VALIDATION_ERROR'
  | 'DUPLICATE_CNIC'
  | 'DUPLICATE_PASSPORT_NUMBER'
  | 'DUPLICATE_REGISTRATION_NUMBER'
  | 'ASSIGNMENT_FIELD_LOCKED'
  | 'STALE_CANDIDATE'
  | 'IDEMPOTENCY_CONFLICT'
  | 'MISSING_IDEMPOTENCY_KEY'
  | 'INVALID_IDEMPOTENCY_KEY'
  | 'IDEMPOTENCY_IN_PROGRESS'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminCandidateError {
  code: AdminCandidateErrorCode;
  /** The backend's own already-localized message, when present -- prefer this over a hardcoded translation for VALIDATION_ERROR, DUPLICATE_* codes, and ASSIGNMENT_FIELD_LOCKED, which cover many distinct underlying reasons. */
  message?: string;
  /** The field the first envelope error applies to, for form-level mapping (e.g. 'cnic', 'passport_number', 'registration_number', 'country_code'). */
  field?: string;
  retryAfterSeconds?: number;
}

/**
 * Server-side list filters for GET /api/v1/admin/candidates
 * (Admin::Candidates::IndexQuery). `search` matches full_name (partial) or
 * an exact CNIC/passport/reference-number match, in one field, mirroring
 * the backend's own single combined search parameter -- there is no
 * separate per-field search on this endpoint. `status` is a single
 * workflow-stage code (not an array): the backend's own ALLOWED_FILTERS
 * takes exactly one value per filter, unlike the document-review queue's
 * multi-value status filter.
 */
/** Also narrows by the registered (import batch) date range. */
export interface AdminCandidateListFilters extends RegisteredDateRange {
  search?: string;
  status?: string;
  countryCode?: string;
  projectCode?: string;
  craftCode?: string;
  /** Candidates with a recorded flight who have (`uploaded`) or have not (`missing`) uploaded their boarding pass. */
  boardingPass?: AdminCandidateBoardingPassFilter;
  /** One file (registration) number or a range such as `900001-900050`. */
  registrationNumber?: string;
  /** Candidates whose SMS go out from the brand name (`masking`) or the `short_code`. */
  smsSender?: SmsSender;
}

export type AdminCandidateBoardingPassFilter = 'uploaded' | 'missing';

/** Matches Admin::Candidates::IndexQuery::ALLOWED_SORTS exactly -- a leading `-` means descending, mirroring the backend's own convention. */
export type AdminCandidateListSort = 'created_at' | '-created_at' | 'full_name' | '-full_name' | 'registration_number' | '-registration_number';

export interface AdminCandidateListPage {
  number?: number;
  size?: number;
}

export interface AdminCandidatePagination {
  page: number;
  perPage: number;
  totalCount: number;
  totalPages: number;
}

/**
 * List rows carry the exact same shape as a single candidate detail --
 * Admin::CandidatesController#index and #show both serialize through the
 * same Admin::CandidateSerializer, so there is no separate slimmer "summary"
 * type to define here (do not invent one the backend doesn't return).
 */
/** Zero-filled count for one canonical workflow stage, scoped by every active filter except `status`. */
export interface AdminCandidateStatusSummaryRow {
  code: string;
  count: number;
}

export interface AdminCandidateListResult {
  items: AdminCandidateDetail[];
  pagination: AdminCandidatePagination;
  /** Echoes back which filters the backend actually applied (Admin::Candidates::IndexQuery#applied_filters) -- informational only, never used to drive UI state (the URL already owns that). */
  appliedFilters: Record<string, string>;
  summary: AdminCandidateStatusSummaryRow[];
  /** Among candidates with a recorded flight: how many have and have not uploaded their boarding pass, under every filter except the boarding pass one. */
  boardingPassSummary?: { uploaded: number; missing: number };
}

export interface AdminCandidateClient {
  getCandidate(candidateId: string): Promise<AdminCandidateDetail>;
  /** GET /api/v1/admin/mobilizations -- candidates whose flight is recorded. */
  listMobilizations(filters: MobilizationFilters, sort: MobilizationSort | undefined, page: MobilizationPage): Promise<MobilizationListResult>;
  listCandidates(
    filters: AdminCandidateListFilters,
    sort: AdminCandidateListSort | undefined,
    page: AdminCandidateListPage
  ): Promise<AdminCandidateListResult>;
  /** GET /api/v1/admin/candidates/export -- every candidate matching the filters, as a CSV file. */
  exportCandidates(filters: AdminCandidateListFilters, sort: AdminCandidateListSort | undefined): Promise<{ blob: Blob; filename: string }>;
  /** GET /api/v1/admin/mobilizations/export -- every departure matching the filters, as a CSV file. */
  exportMobilizations(filters: MobilizationFilters, sort: MobilizationSort | undefined): Promise<{ blob: Blob; filename: string }>;
  createCandidate(input: CreateCandidateInput): Promise<AdminCandidateDetail>;
  updateCandidate(input: UpdateCandidateInput): Promise<AdminCandidateDetail>;
  /** Approve or reject the candidate's profile photo (a rejected photo is removed). */
  decideProfilePhoto(candidateId: string, decision: 'approved' | 'rejected'): Promise<AdminCandidateProfilePhoto>;
  getCountries(): Promise<ReferenceDataItem[]>;
  getProjects(): Promise<ReferenceDataItem[]>;
  getCrafts(): Promise<ReferenceDataItem[]>;
}
