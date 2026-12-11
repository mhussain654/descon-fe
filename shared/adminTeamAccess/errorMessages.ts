// Maps every TeamAccessErrorCode to the shared translation key that explains it.
// Server-provided messages are preferred over these when present.
import type { TeamAccessErrorCode } from './types';

export const TEAM_ACCESS_ERROR_KEYS: Record<TeamAccessErrorCode, string> = {
  FORBIDDEN: 'dsForbiddenDescription',
  NOT_FOUND: 'adminTeamAccessMemberNotFound',
  VALIDATION: 'somethingWentWrong',
  BAD_REQUEST: 'somethingWentWrong',
  INACTIVE_ACCOUNT: 'staffAuthInactiveAccountError',
  SESSION_EXPIRED: 'dsSessionExpiredDescription',
  NETWORK_ERROR: 'networkError',
  OFFLINE: 'dsOfflineDescription',
  SERVER_ERROR: 'somethingWentWrong',
  UNKNOWN: 'somethingWentWrong',
};
