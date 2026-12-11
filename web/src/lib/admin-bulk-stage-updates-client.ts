// Web configuration for the admin Bulk stage update client, wired to the real
// backend (shared/adminBulkStageUpdates). Web-only admin workflow.
import { createAdminBulkStageUpdatesClient } from '../../../shared/adminBulkStageUpdates/realAdminBulkStageUpdatesClient';
import type { AdminBulkStageUpdatesClient } from '../../../shared/adminBulkStageUpdates/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

export type * from '../../../shared/adminBulkStageUpdates/types';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Reads the same persisted key LanguageContext.tsx itself reads/writes -- the backend localizes response messages from this header. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminBulkStageUpdatesClient: AdminBulkStageUpdatesClient = createAdminBulkStageUpdatesClient({
  apiClient,
  staffAuthClient,
  getLocale,
});
