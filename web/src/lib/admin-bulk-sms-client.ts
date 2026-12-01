// Web configuration for the admin bulk SMS client, wired to the real backend
// (shared/adminBulkSms/realAdminBulkSmsClient.ts). Developer-only, web-only
// (AGENTS.md: "administrative workflows remain web-focused").
import { createAdminBulkSmsClient } from '../../../shared/adminBulkSms/realAdminBulkSmsClient';
import type { AdminBulkSmsClient } from '../../../shared/adminBulkSms/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

export type * from '../../../shared/adminBulkSms/types';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Reads the same persisted key LanguageContext.tsx itself reads/writes -- the backend localizes response messages from this header. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminBulkSmsClient: AdminBulkSmsClient = createAdminBulkSmsClient({ apiClient, staffAuthClient, getLocale });
