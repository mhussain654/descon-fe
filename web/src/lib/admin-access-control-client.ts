// Web configuration for the access control client, wired to the real backend
// (shared/adminAccessControl/realAdminAccessControlClient.ts). Web-only.
import { createAdminAccessControlClient } from '../../../shared/adminAccessControl/realAdminAccessControlClient';
import type { AdminAccessControlClient } from '../../../shared/adminAccessControl/types';
import { apiClient } from './api-client';
import { staffAuthClient } from './staff-auth-client';

export type {
  AccessControlError,
  AccessControlSnapshot,
  AccessModuleSetting,
  AccessTier,
  AdminAccessControlClient,
  NewTierInput,
  TierInput,
} from '../../../shared/adminAccessControl/types';

const LANGUAGE_STORAGE_KEY = 'descon.language';

/** Reads the same persisted key LanguageContext.tsx reads/writes. */
function getLocale(): 'en' | 'ur' {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
}

export const adminAccessControlClient: AdminAccessControlClient = createAdminAccessControlClient({ apiClient, staffAuthClient, getLocale });
