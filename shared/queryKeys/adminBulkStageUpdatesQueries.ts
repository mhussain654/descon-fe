// Query keys for the admin Bulk stage update page. `locale` is part of each key
// so a language switch is a separate cache entry, never a stale-locale overwrite.
import type { BulkStageFilters } from '../adminBulkStageUpdates/types';
import type { Language } from '../i18n/translations';

export const adminBulkStageUpdatesQueries = {
  all: ['adminBulkStageUpdates'] as const,
  candidatesAll: ['adminBulkStageUpdates', 'candidates'] as const,
  candidates: (locale: Language, filters: BulkStageFilters, page: number) =>
    ['adminBulkStageUpdates', 'candidates', locale, filters, page] as const,
  historyAll: ['adminBulkStageUpdates', 'history'] as const,
  history: (locale: Language, page: number) => ['adminBulkStageUpdates', 'history', locale, page] as const,
  detail: (locale: Language, id: string) => ['adminBulkStageUpdates', 'detail', locale, id] as const,
};
