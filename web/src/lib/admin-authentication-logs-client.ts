// Web configuration for the developer-only Authentication page client, wired
// to the real backend (shared/adminAuthenticationLogs/realAdminAuthenticationLogsClient.ts).
// Web-only.
import { createAdminAuthenticationLogsClient } from '../../../shared/adminAuthenticationLogs/realAdminAuthenticationLogsClient';
import type { AdminAuthenticationLogsClient } from '../../../shared/adminAuthenticationLogs/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Reads the same persisted key LanguageContext.tsx reads/writes. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminAuthenticationLogsClient: AdminAuthenticationLogsClient = createAdminAuthenticationLogsClient({
  apiClient,
  staffAuthClient,
  getLocale,
});
