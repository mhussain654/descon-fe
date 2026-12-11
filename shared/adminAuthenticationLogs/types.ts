// Developer-only Authentication page, wired to the real backend documented in
// descon-be's openapi.yaml:
//   GET /api/v1/admin/authentication_logs/candidates
//   GET /api/v1/admin/authentication_logs/candidates/{id}
//   GET /api/v1/admin/authentication_logs/candidates/export
//   GET /api/v1/admin/authentication_logs/staff
//   GET /api/v1/admin/authentication_logs/staff/{id}
//
// Read-only: how many sign-in codes (OTPs) each candidate was sent, how many
// times they signed in and when they last used the app, and the same sign-in
// activity for staff accounts. Web-only.
import type { StaffStatus } from '../auth/staffTypes';
import type { CsvExportFile } from '../staffExports/downloadStaffCsv';

/** Signed in to the app now, signed in once but not now, or never. */
export type CandidateSignInActivity = 'signed_in' | 'signed_out' | 'never_signed_in';

export const CANDIDATE_SIGN_IN_ACTIVITIES: CandidateSignInActivity[] = ['signed_in', 'signed_out', 'never_signed_in'];

/** Backend `sort` values without the `-` (descending) prefix. */
export type CandidateSignInSortField = 'last_login_at' | 'last_seen_at' | 'login_count' | 'otp_count' | 'full_name';
export type StaffSignInSortField = 'last_login_at' | 'last_seen_at' | 'login_count' | 'email';

/** `-field` sorts newest/largest first; the backend default is `-last_login_at`. */
export type SortValue<Field extends string> = Field | `-${Field}`;

export const CANDIDATE_SIGN_IN_SORTS: SortValue<CandidateSignInSortField>[] = [
  '-last_login_at',
  '-last_seen_at',
  '-login_count',
  '-otp_count',
  'full_name',
];
export const STAFF_SIGN_IN_SORTS: SortValue<StaffSignInSortField>[] = ['-last_login_at', '-last_seen_at', '-login_count', 'email'];

export interface CandidateSignIn {
  id: string;
  fullName: string;
  registrationNumber?: number;
  cnic: string;
  active: boolean;
  /** The fixed-code demo account Google Play and App Store reviewers use. */
  storeReviewAccount: boolean;
  /** Every sign-in code sent, including ones never entered and resends. */
  otpCount: number;
  lastOtpAt?: string;
  /** Successful sign-ins. */
  loginCount: number;
  lastLoginAt?: string;
  /** Last app use, at most five minutes behind. */
  lastSeenAt?: string;
}

export interface StaffSignIn {
  id: string;
  email: string;
  /** A role code: one of StaffRole, or a tier a developer added. */
  role: string;
  staffState: StaffStatus;
  locked: boolean;
  /** Wrong passwords since the last successful sign-in (also cleared when a lock ends). */
  failedAttempts: number;
  loginCount: number;
  lastLoginAt?: string;
  lastSeenAt?: string;
}

export type OtpStatus = 'used' | 'locked' | 'expired' | 'pending';

export interface CandidateSessionEntry {
  signedInAt: string;
  lastSeenAt: string;
  signedOutAt?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface CandidateOtpEntry {
  sentAt: string;
  status: OtpStatus;
  usedAt?: string;
  wrongAttempts: number;
  ipAddress?: string;
}

export interface CandidateSignInDetail extends CandidateSignIn {
  signIns: CandidateSessionEntry[];
  otps: CandidateOtpEntry[];
}

export interface StaffAuthenticationEvent {
  eventCode: string;
  occurredAt: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface StaffSignInDetail extends StaffSignIn {
  events: StaffAuthenticationEvent[];
}

export interface SignInListQuery<Field extends string> {
  search?: string;
  sort?: SortValue<Field>;
  page?: number;
}

export interface CandidateSignInListQuery extends SignInListQuery<CandidateSignInSortField> {
  activity?: CandidateSignInActivity;
  /** Day the app was last used (YYYY-MM-DD, Pakistan time); either end may be open. */
  lastSeenFrom?: string;
  lastSeenTo?: string;
}

export type StaffSignInListQuery = SignInListQuery<StaffSignInSortField>;

export interface SignInListPagination {
  page: number;
  perPage: number;
  totalCount: number;
  totalPages: number;
}

export interface SignInListResult<Row> {
  items: Row[];
  pagination: SignInListPagination;
}

export type AuthenticationLogErrorCode =
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AuthenticationLogError {
  code: AuthenticationLogErrorCode;
  /** Already-localized server message, when the backend provided one. */
  message?: string;
}

export interface AdminAuthenticationLogsClient {
  listCandidates(query: CandidateSignInListQuery): Promise<SignInListResult<CandidateSignIn>>;
  getCandidate(id: string): Promise<CandidateSignInDetail>;
  /** Every candidate the search and filters match, in the chosen order, as CSV. */
  exportCandidates(query: CandidateSignInListQuery): Promise<CsvExportFile>;
  listStaff(query: StaffSignInListQuery): Promise<SignInListResult<StaffSignIn>>;
  getStaff(id: string): Promise<StaffSignInDetail>;
}
