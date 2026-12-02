// Web configuration for the Contact SMS client (shared/adminContactSms). Developer-only, web-only.
import { createAdminContactSmsClient } from '../../../shared/adminContactSms/realAdminContactSmsClient';
import type { AdminContactSmsClient } from '../../../shared/adminContactSms/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

export type * from '../../../shared/adminContactSms/types';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Same persisted key LanguageContext reads; the backend localizes messages from it. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminContactSmsClient: AdminContactSmsClient = createAdminContactSmsClient({ apiClient, staffAuthClient, getLocale });
