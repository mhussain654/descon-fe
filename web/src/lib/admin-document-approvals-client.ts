// Web configuration for the admin document approvals client, wired to the real
// backend (shared/adminDocumentApprovals). Web-only admin workflow.
import { createAdminDocumentApprovalsClient } from '../../../shared/adminDocumentApprovals/realAdminDocumentApprovalsClient';
import type { AdminDocumentApprovalsClient } from '../../../shared/adminDocumentApprovals/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

export type * from '../../../shared/adminDocumentApprovals/types';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Reads the same persisted key LanguageContext.tsx itself reads/writes -- the backend localizes response messages from this header. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminDocumentApprovalsClient: AdminDocumentApprovalsClient = createAdminDocumentApprovalsClient({
  apiClient,
  staffAuthClient,
  getLocale,
});
