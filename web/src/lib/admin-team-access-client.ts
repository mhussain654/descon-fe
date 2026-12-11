// Web configuration for the Team access client, wired to the real backend
// (shared/adminTeamAccess/realAdminTeamAccessClient.ts). Web-only.
import { createAdminTeamAccessClient } from '../../../shared/adminTeamAccess/realAdminTeamAccessClient';
import type { AdminTeamAccessClient } from '../../../shared/adminTeamAccess/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

export type {
  AccessLevel,
  AdminTeamAccessClient,
  ScopeKind,
  TeamAccessChange,
  TeamAccessError,
  TeamMember,
  TeamMemberAccess,
  TeamModuleAccess,
} from '../../../shared/adminTeamAccess/types';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Reads the same persisted key LanguageContext.tsx reads/writes. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminTeamAccessClient: AdminTeamAccessClient = createAdminTeamAccessClient({ apiClient, staffAuthClient, getLocale });
