// Query keys for the Contact SMS page. `locale` is part of each key so a
// language switch is a separate cache entry, never a stale-locale overwrite.
import type { Language } from '../i18n/translations';
import type { ContactsQuery, ImportRowStatus } from '../adminContactSms/types';

export const adminContactSmsQueries = {
  all: ['adminContactSms'] as const,
  groups: (locale: Language) => ['adminContactSms', 'groups', locale] as const,
  imports: (locale: Language) => ['adminContactSms', 'imports', locale] as const,
  importRows: (locale: Language, id: string, status: ImportRowStatus | '', page: number) =>
    ['adminContactSms', 'importRows', locale, id, status, page] as const,
  contacts: (locale: Language, query: ContactsQuery) => ['adminContactSms', 'contacts', locale, query] as const,
  templates: (locale: Language) => ['adminContactSms', 'templates', locale] as const,
  batches: (locale: Language) => ['adminContactSms', 'batches', locale] as const,
};
