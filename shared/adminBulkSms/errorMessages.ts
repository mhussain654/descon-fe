// Maps every AdminBulkSmsErrorCode to the shared translation key that explains
// it. A server-provided, already-localized message is preferred when present;
// these are the fallback.
import type { AdminBulkSmsErrorCode } from './types';

export const BULK_SMS_ERROR_KEYS: Record<AdminBulkSmsErrorCode, string> = {
  VALIDATION_FAILED: 'somethingWentWrong',
  FORBIDDEN: 'dsForbiddenDescription',
  INACTIVE_ACCOUNT: 'staffAuthInactiveAccountError',
  SESSION_EXPIRED: 'dsSessionExpiredDescription',
  NOT_FOUND: 'somethingWentWrong',
  NOTHING_TO_SEND: 'adminBulkSmsErrorNothingToSend',
  IDEMPOTENCY_CONFLICT: 'adminCandidateAiCallIdempotencyConflictError',
  MISSING_IDEMPOTENCY_KEY: 'somethingWentWrong',
  RATE_LIMITED: 'authRateLimitedError',
  NETWORK_ERROR: 'networkError',
  OFFLINE: 'dsOfflineDescription',
  SERVER_ERROR: 'somethingWentWrong',
  UNKNOWN: 'somethingWentWrong',
};
