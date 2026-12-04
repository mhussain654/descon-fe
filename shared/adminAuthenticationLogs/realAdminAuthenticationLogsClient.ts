// Real AdminAuthenticationLogsClient, calling the backend documented in
// descon-be's openapi.yaml (GET /api/v1/admin/authentication_logs/...).
//
// Same shape as realAdminJobLogsClient.ts: authenticatedDataRequest so a 400
// or 404 reaches the caller intact.
import type { ApiClient, ApiError } from '../api-client';
import type { StaffAuthClient, StaffAuthError, StaffRole, StaffStatus } from '../auth/staffTypes';
import { downloadStaffCsv } from '../staffExports/downloadStaffCsv';
import type {
  AdminAuthenticationLogsClient,
  AuthenticationLogError,
  CandidateOtpEntry,
  CandidateSessionEntry,
  CandidateSignIn,
  CandidateSignInDetail,
  CandidateSignInListQuery,
  OtpStatus,
  SignInListPagination,
  SignInListResult,
  StaffAuthenticationEvent,
  StaffSignIn,
  StaffSignInDetail,
  StaffSignInListQuery,
} from './types';

interface CandidateResponse {
  id: string;
  full_name: string;
  registration_number: number | null;
  cnic: string;
  active: boolean;
  store_review_account: boolean;
  otp_count: number;
  last_otp_at: string | null;
  login_count: number;
  last_login_at: string | null;
  last_seen_at: string | null;
}

interface CandidateDetailResponse extends CandidateResponse {
  sign_ins?: Array<{
    signed_in_at: string;
    last_seen_at: string;
    signed_out_at: string | null;
    ip_address: string | null;
    user_agent: string | null;
  }>;
  otps?: Array<{ sent_at: string; status: string; used_at: string | null; wrong_attempts: number; ip_address: string | null }>;
}

interface StaffResponse {
  id: string;
  email: string;
  role: StaffRole;
  staff_state: StaffStatus;
  locked: boolean;
  failed_attempts: number;
  login_count: number;
  last_login_at: string | null;
  last_seen_at: string | null;
}

interface StaffDetailResponse extends StaffResponse {
  events?: Array<{ event_code: string; occurred_at: string; ip_address: string | null; user_agent: string | null }>;
}

export interface RealAdminAuthenticationLogsClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  /** Read fresh on every call so a language switch is reflected immediately. */
  getLocale: () => 'en' | 'ur';
}

const OTP_STATUSES: OtpStatus[] = ['used', 'locked', 'expired', 'pending'];

/** Builds the query string; unset values are left out so the backend applies its defaults. */
export function buildSignInListQuery(query: CandidateSignInListQuery | StaffSignInListQuery): string {
  const entries: Array<[string, string | undefined]> = [
    ['search', query.search?.trim() || undefined],
    ['filter[activity]', 'activity' in query ? query.activity : undefined],
    ['filter[last_seen_from]', 'lastSeenFrom' in query ? query.lastSeenFrom : undefined],
    ['filter[last_seen_to]', 'lastSeenTo' in query ? query.lastSeenTo : undefined],
    ['sort', query.sort],
    ['page[number]', query.page && query.page > 1 ? String(query.page) : undefined],
  ];
  const params = entries
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  return params.length > 0 ? `?${params.join('&')}` : '';
}

const optional = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

function toCandidate(data: CandidateResponse): CandidateSignIn {
  return {
    id: data.id,
    fullName: data.full_name,
    registrationNumber: optional(data.registration_number),
    cnic: data.cnic,
    active: data.active,
    storeReviewAccount: data.store_review_account === true,
    otpCount: data.otp_count ?? 0,
    lastOtpAt: optional(data.last_otp_at),
    loginCount: data.login_count ?? 0,
    lastLoginAt: optional(data.last_login_at),
    lastSeenAt: optional(data.last_seen_at),
  };
}

function toCandidateDetail(data: CandidateDetailResponse): CandidateSignInDetail {
  const signIns: CandidateSessionEntry[] = (data.sign_ins ?? []).map((entry) => ({
    signedInAt: entry.signed_in_at,
    lastSeenAt: entry.last_seen_at,
    signedOutAt: optional(entry.signed_out_at),
    ipAddress: optional(entry.ip_address),
    userAgent: optional(entry.user_agent),
  }));
  const otps: CandidateOtpEntry[] = (data.otps ?? []).map((entry) => ({
    sentAt: entry.sent_at,
    status: (OTP_STATUSES as string[]).includes(entry.status) ? (entry.status as OtpStatus) : 'expired',
    usedAt: optional(entry.used_at),
    wrongAttempts: entry.wrong_attempts ?? 0,
    ipAddress: optional(entry.ip_address),
  }));
  return { ...toCandidate(data), signIns, otps };
}

function toStaff(data: StaffResponse): StaffSignIn {
  return {
    id: data.id,
    email: data.email,
    role: data.role,
    staffState: data.staff_state,
    locked: data.locked === true,
    failedAttempts: data.failed_attempts ?? 0,
    loginCount: data.login_count ?? 0,
    lastLoginAt: optional(data.last_login_at),
    lastSeenAt: optional(data.last_seen_at),
  };
}

function toStaffDetail(data: StaffDetailResponse): StaffSignInDetail {
  const events: StaffAuthenticationEvent[] = (data.events ?? []).map((event) => ({
    eventCode: event.event_code,
    occurredAt: event.occurred_at,
    ipAddress: optional(event.ip_address),
    userAgent: optional(event.user_agent),
  }));
  return { ...toStaff(data), events };
}

function toPagination(raw: unknown): SignInListPagination {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const number = (key: string, fallback: number) => (typeof value[key] === 'number' ? (value[key] as number) : fallback);
  return { page: number('page', 1), perPage: number('per_page', 0), totalCount: number('total_count', 0), totalPages: number('total_pages', 0) };
}

/** A StaffAuthError (from authenticatedDataRequest's own refresh path) has no `status`. */
function isStaffAuthError(error: unknown): error is StaffAuthError {
  return !!error && typeof error === 'object' && 'code' in error && !('status' in error);
}

function toError(error: unknown): AuthenticationLogError {
  if (isStaffAuthError(error)) {
    if (error.code === 'SESSION_EXPIRED' || error.code === 'NETWORK_ERROR' || error.code === 'OFFLINE') return { code: error.code };
    return { code: 'UNKNOWN' };
  }

  const apiError = error as ApiError;
  if (!apiError || typeof apiError !== 'object' || !('code' in apiError)) return { code: 'UNKNOWN' };
  if (apiError.code === 'OFFLINE') return { code: 'OFFLINE' };
  if (apiError.code === 'NETWORK_ERROR' || apiError.code === 'TIMEOUT') return { code: 'NETWORK_ERROR' };
  if (apiError.status === 403) {
    return { code: apiError.serverCode === 'inactive_account' ? 'INACTIVE_ACCOUNT' : 'FORBIDDEN', message: apiError.message };
  }
  if (apiError.status === 400) return { code: 'BAD_REQUEST', message: apiError.message };
  if (apiError.status === 404) return { code: 'NOT_FOUND' };
  if (apiError.status >= 500) return { code: 'SERVER_ERROR' };
  return { code: 'UNKNOWN', message: apiError.message };
}

export function createAdminAuthenticationLogsClient(options: RealAdminAuthenticationLogsClientOptions): AdminAuthenticationLogsClient {
  const { apiClient, staffAuthClient, getLocale } = options;
  const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Locale': getLocale() });

  async function list<Response, Row>(path: string, map: (data: Response) => Row): Promise<SignInListResult<Row>> {
    try {
      const result = await staffAuthClient.authenticatedDataRequest((token) => apiClient.getWithMeta<Response[]>(path, { headers: headers(token) }));
      if (!result) throw { code: 'UNKNOWN' } satisfies AuthenticationLogError;

      const meta = result.meta as { pagination?: unknown } | undefined;
      return { items: Array.isArray(result.data) ? result.data.map(map) : [], pagination: toPagination(meta?.pagination) };
    } catch (error) {
      throw toError(error);
    }
  }

  async function show<Response, Detail>(path: string, map: (data: Response) => Detail): Promise<Detail> {
    try {
      const result = await staffAuthClient.authenticatedDataRequest((token) => apiClient.get<Response>(path, { headers: headers(token) }));
      if (!result) throw { code: 'UNKNOWN' } satisfies AuthenticationLogError;
      return map(result);
    } catch (error) {
      throw toError(error);
    }
  }

  return {
    listCandidates: (query) => list(`/admin/authentication_logs/candidates${buildSignInListQuery(query)}`, toCandidate),
    async exportCandidates(query) {
      try {
        const path = `/admin/authentication_logs/candidates/export${buildSignInListQuery({ ...query, page: undefined })}`;
        const file = await downloadStaffCsv({ apiClient, staffAuthClient, getLocale, path, name: 'candidate-sign-ins' });
        if (!file) throw { code: 'UNKNOWN' } satisfies AuthenticationLogError;
        return file;
      } catch (error) {
        throw toError(error);
      }
    },
    getCandidate: (id) => show(`/admin/authentication_logs/candidates/${encodeURIComponent(id)}`, toCandidateDetail),
    listStaff: (query) => list(`/admin/authentication_logs/staff${buildSignInListQuery(query)}`, toStaff),
    getStaff: (id) => show(`/admin/authentication_logs/staff/${encodeURIComponent(id)}`, toStaffDetail),
  };
}
