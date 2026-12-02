// Real AdminCandidateOtpsClient, calling the backend documented in descon-be's
// openapi.yaml (see ./types.ts), authenticated like realAdminCandidateSmsClient.ts.
import type { ApiClient, ApiError } from '../api-client';
import type { StaffAuthClient, StaffAuthError } from '../auth/staffTypes';
import type { Language } from '../i18n/translations';
import type {
  AdminCandidateOtpError,
  AdminCandidateOtpErrorCode,
  AdminCandidateOtpsClient,
  CandidateOtp,
  CandidateOtpOverview,
  SentCandidateOtp,
} from './types';
import { toStaffActorRef } from '../staffActors/staffActor';

interface OtpResponse {
  sent_at: string;
  expires_at: string;
  status: CandidateOtp['status'];
  used_at: string | null;
  wrong_attempts: number;
  sent_by: { id: string; role: string; name: string | null } | null;
}

interface OverviewResponse {
  default_locale: Language;
  sender_name: string | null;
  otps: OtpResponse[];
}

interface SentResponse extends OtpResponse {
  code: string;
  sms_sent: boolean;
  sms_error_code: string | null;
}

export interface RealAdminCandidateOtpsClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  getLocale: () => Language;
}

function toOtp(data: OtpResponse): CandidateOtp {
  return {
    sentAt: data.sent_at,
    expiresAt: data.expires_at,
    status: data.status,
    usedAt: data.used_at ?? undefined,
    wrongAttempts: data.wrong_attempts,
    sentBy: toStaffActorRef(data.sent_by),
  };
}

const SERVER_CODE_TO_ERROR: Partial<Record<string, AdminCandidateOtpErrorCode>> = {
  validation_failed: 'VALIDATION_FAILED',
  inactive_account: 'INACTIVE_ACCOUNT',
};

function isStaffAuthError(error: unknown): error is StaffAuthError {
  return !!error && typeof error === 'object' && 'code' in error && !('status' in error);
}

export function toAdminCandidateOtpError(error: unknown): AdminCandidateOtpError {
  if (isStaffAuthError(error)) {
    if (error.code === 'SESSION_EXPIRED' || error.code === 'NETWORK_ERROR' || error.code === 'OFFLINE') return { code: error.code };
    return { code: 'UNKNOWN' };
  }
  const apiError = error as ApiError;
  if (!apiError || typeof apiError !== 'object' || !('code' in apiError)) return { code: 'UNKNOWN' };
  if (apiError.code === 'OFFLINE') return { code: 'OFFLINE' };
  if (apiError.code === 'NETWORK_ERROR' || apiError.code === 'TIMEOUT') return { code: 'NETWORK_ERROR' };

  const mapped = apiError.serverCode ? SERVER_CODE_TO_ERROR[apiError.serverCode] : undefined;
  if (mapped) return { code: mapped, message: apiError.message };
  if (apiError.status === 403) return { code: 'FORBIDDEN', message: apiError.message };
  if (apiError.status === 404) return { code: 'NOT_FOUND', message: apiError.message };
  if (apiError.status === 422) return { code: 'VALIDATION_FAILED', message: apiError.message };
  if (apiError.status === 429) return { code: 'RATE_LIMITED', message: apiError.message };
  if (apiError.status >= 500) return { code: 'SERVER_ERROR' };
  return { code: 'UNKNOWN', message: apiError.message };
}

export function createAdminCandidateOtpsClient(options: RealAdminCandidateOtpsClientOptions): AdminCandidateOtpsClient {
  const { apiClient, staffAuthClient, getLocale } = options;
  const path = (candidateId: string) => `/admin/candidates/${encodeURIComponent(candidateId)}/otps`;

  return {
    async getOverview(candidateId) {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.get<OverviewResponse>(path(candidateId), { headers: { Authorization: `Bearer ${token}`, 'X-Locale': getLocale() } })
        );
        if (!data) throw { code: 'UNKNOWN' } satisfies AdminCandidateOtpError;
        return { defaultLocale: data.default_locale, senderName: data.sender_name ?? undefined, otps: data.otps.map(toOtp) } satisfies CandidateOtpOverview;
      } catch (error) {
        throw toAdminCandidateOtpError(error);
      }
    },

    async send(candidateId, locale) {
      try {
        const data = await staffAuthClient.authenticatedDataRequest((token) =>
          apiClient.post<SentResponse>(path(candidateId), { otp: { locale } }, { headers: { Authorization: `Bearer ${token}`, 'X-Locale': getLocale() } })
        );
        if (!data) throw { code: 'UNKNOWN' } satisfies AdminCandidateOtpError;
        return { ...toOtp(data), code: data.code, smsSent: data.sms_sent, smsErrorCode: data.sms_error_code ?? undefined } satisfies SentCandidateOtp;
      } catch (error) {
        throw toAdminCandidateOtpError(error);
      }
    },
  };
}
