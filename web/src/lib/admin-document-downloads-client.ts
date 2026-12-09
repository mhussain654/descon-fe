// Web configuration for the admin Download documents client, wired to the real
// backend (shared/adminDocumentDownloads). Web-only admin workflow.
import { createAdminDocumentDownloadsClient } from '../../../shared/adminDocumentDownloads/realAdminDocumentDownloadsClient';
import type { AdminDocumentDownloadsClient } from '../../../shared/adminDocumentDownloads/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

export type * from '../../../shared/adminDocumentDownloads/types';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Reads the same persisted key LanguageContext.tsx itself reads/writes -- the backend localizes response messages from this header. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminDocumentDownloadsClient: AdminDocumentDownloadsClient = createAdminDocumentDownloadsClient({
  apiClient,
  staffAuthClient,
  getLocale,
});
