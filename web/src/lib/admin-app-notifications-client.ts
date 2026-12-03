// Web configuration for the admin Notifications client, wired to the real
// backend (shared/adminAppNotifications). Web-only admin workflow.
import { createAdminAppNotificationsClient } from '../../../shared/adminAppNotifications/realAdminAppNotificationsClient';
import type { AdminAppNotificationsClient } from '../../../shared/adminAppNotifications/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

export type * from '../../../shared/adminAppNotifications/types';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Reads the same persisted key LanguageContext.tsx itself reads/writes -- the backend localizes response messages from this header. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminAppNotificationsClient: AdminAppNotificationsClient = createAdminAppNotificationsClient({
  apiClient,
  staffAuthClient,
  getLocale,
});
