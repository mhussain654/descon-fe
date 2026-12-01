// Query keys for the admin bulk SMS page. `locale` is part of each key so a
// language switch is a separate cache entry, never a stale-locale overwrite.
import type { Language } from '../i18n/translations';
import type { BulkSmsCandidatesQuery } from '../adminBulkSms/types';

export const adminBulkSmsQueries = {
  all: ['adminBulkSms'] as const,
  templates: (locale: Language) => ['adminBulkSms', 'templates', locale] as const,
  candidates: (locale: Language, query: BulkSmsCandidatesQuery) => ['adminBulkSms', 'candidates', locale, query] as const,
  candidatesAll: ['adminBulkSms', 'candidates'] as const,
  batches: (locale: Language) => ['adminBulkSms', 'batches', locale] as const,
  batch: (locale: Language, id: string) => ['adminBulkSms', 'batch', locale, id] as const,
};
