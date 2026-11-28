// Web configuration for the admin candidate OTP client, wired to the real
// backend (shared/adminCandidateOtps/realAdminCandidateOtpsClient.ts).
// Admin-only, web-only.
import { createAdminCandidateOtpsClient } from '../../../shared/adminCandidateOtps/realAdminCandidateOtpsClient';
import type { AdminCandidateOtpsClient } from '../../../shared/adminCandidateOtps/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Reads the same persisted key LanguageContext.tsx reads/writes; the backend localizes messages from this header. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminCandidateOtpsClient: AdminCandidateOtpsClient = createAdminCandidateOtpsClient({
  apiClient,
  staffAuthClient,
  getLocale,
});
