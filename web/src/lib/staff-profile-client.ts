// Web configuration for the staff member's own profile client (shared/staffProfile).
import { createStaffProfileClient } from '../../../shared/staffProfile/realStaffProfileClient';
import type { StaffProfileClient } from '../../../shared/staffProfile/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

export type { StaffProfileClient, StaffProfileError } from '../../../shared/staffProfile/types';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Same persisted key LanguageContext reads; the backend localizes messages from it. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const staffProfileClient: StaffProfileClient = createStaffProfileClient({ apiClient, staffAuthClient, getLocale });
