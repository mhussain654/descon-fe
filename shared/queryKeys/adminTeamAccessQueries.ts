// Query key factory for the Team access page. `locale` is part of the key so a
// language switch (module names are localized) is a different cache entry.
import type { Language } from '../i18n/translations';

export const adminTeamAccessQueries = {
  all: ['adminTeamAccess'] as const,
  list: (page: number, locale: Language) => ['adminTeamAccess', 'list', page, locale] as const,
  access: (memberId: string, locale: Language) => ['adminTeamAccess', 'access', memberId, locale] as const,
};
