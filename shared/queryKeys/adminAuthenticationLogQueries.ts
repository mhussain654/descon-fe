// Query key factory for the developer-only Authentication page. `locale` is
// part of the key so a language switch is a different cache entry.
import type { CandidateSignInListQuery, StaffSignInListQuery } from '../adminAuthenticationLogs/types';
import type { Language } from '../i18n/translations';

export const adminAuthenticationLogQueries = {
  all: ['adminAuthenticationLogs'] as const,
  candidates: (query: CandidateSignInListQuery, locale: Language) => ['adminAuthenticationLogs', 'candidates', query, locale] as const,
  candidate: (id: string, locale: Language) => ['adminAuthenticationLogs', 'candidate', id, locale] as const,
  staff: (query: StaffSignInListQuery, locale: Language) => ['adminAuthenticationLogs', 'staff', query, locale] as const,
  staffMember: (id: string, locale: Language) => ['adminAuthenticationLogs', 'staffMember', id, locale] as const,
};
