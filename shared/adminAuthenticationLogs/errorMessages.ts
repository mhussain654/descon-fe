// Maps every AuthenticationLogErrorCode to the shared translation key that
// explains it. Server-provided messages are preferred over these when present.
import type { AuthenticationLogErrorCode } from './types';

export const AUTHENTICATION_LOG_ERROR_KEYS: Record<AuthenticationLogErrorCode, string> = {
  BAD_REQUEST: 'adminAuthLogsBadFilter',
  NOT_FOUND: 'adminAuthLogsNotFound',
  FORBIDDEN: 'dsForbiddenDescription',
  INACTIVE_ACCOUNT: 'staffAuthInactiveAccountError',
  SESSION_EXPIRED: 'dsSessionExpiredDescription',
  NETWORK_ERROR: 'networkError',
  OFFLINE: 'dsOfflineDescription',
  SERVER_ERROR: 'somethingWentWrong',
  UNKNOWN: 'somethingWentWrong',
};
