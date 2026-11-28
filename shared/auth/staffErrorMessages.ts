// Maps every StaffAuthErrorCode to the shared translation key that explains
// it -- same rationale as errorMessages.ts's candidate-auth map: centralized
// once so a new error code can't ship without a required translation key
// attached to it (see staffErrorMessages.test.ts).
import type { StaffAuthErrorCode } from './staffTypes';

export const STAFF_AUTH_ERROR_KEYS: Record<StaffAuthErrorCode, string> = {
  INVALID_CREDENTIALS: 'staffAuthInvalidCredentialsError',
  INACTIVE_ACCOUNT: 'staffAuthInactiveAccountError',
  TOO_MANY_ATTEMPTS: 'staffAuthTooManyAttemptsError',
  SESSION_EXPIRED: 'dsSessionExpiredTitle',
  FORBIDDEN: 'staffAuthForbiddenError',
  OFFLINE: 'dsOfflineTitle',
  SERVICE_UNAVAILABLE: 'staffAuthServiceUnavailableError',
  SERVER_ERROR: 'staffAuthServerError',
  BLOCKED_BY_NETWORK: 'staffAuthBlockedByNetworkError',
  NETWORK_ERROR: 'networkError',
  UNKNOWN: 'staffAuthUnknownError',
};

/** The "Error code: …" line shown under an unexpected sign-in error: HTTP status plus the first 8 characters of the API request id, enough to find the request in the server logs. Empty when there is nothing to show. */
export function staffAuthErrorReference(error: { httpStatus?: number; requestId?: string }): string {
  return [error.httpStatus ? String(error.httpStatus) : null, error.requestId ? error.requestId.slice(0, 8) : null]
    .filter(Boolean)
    .join(' · ');
}
