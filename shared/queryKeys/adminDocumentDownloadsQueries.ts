// Query keys for the admin Download documents page. `locale` is part of each key
// so a language switch is a separate cache entry, never a stale-locale overwrite.
import type { DocumentDownloadFilters } from '../adminDocumentDownloads/types';
import type { Language } from '../i18n/translations';

export const adminDocumentDownloadsQueries = {
  all: ['adminDocumentDownloads'] as const,
  candidates: (locale: Language, filters: DocumentDownloadFilters, page: number) =>
    ['adminDocumentDownloads', 'candidates', locale, filters, page] as const,
  historyAll: ['adminDocumentDownloads', 'history'] as const,
  history: (locale: Language, page: number) => ['adminDocumentDownloads', 'history', locale, page] as const,
};
