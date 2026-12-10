// Query key for the developer's access control page. `locale` is part of the
// key so a language switch (tier and module names are localized) is a
// different cache entry.
import type { Language } from '../i18n/translations';

export const adminAccessControlQueries = {
  all: ['adminAccessControl'] as const,
  snapshot: (locale: Language) => ['adminAccessControl', 'snapshot', locale] as const,
};
