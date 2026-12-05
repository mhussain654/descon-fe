// Query keys for the admin Notifications page. `locale` is part of each key so a
// language switch is a separate cache entry, never a stale-locale overwrite.
import type { Language } from '../i18n/translations';

export const adminAppNotificationsQueries = {
  setting: (locale: Language) => ['adminAppNotifications', 'setting', locale] as const,
  list: (locale: Language, page: number) => ['adminAppNotifications', 'list', locale, page] as const,
  listAll: ['adminAppNotifications', 'list'] as const,
  detail: (locale: Language, announcementId: string) => ['adminAppNotifications', 'detail', locale, announcementId] as const,
  recipients: (locale: Language, announcementId: string, page: number) => ['adminAppNotifications', 'recipients', locale, announcementId, page] as const,
  candidate: (locale: Language, candidateId: string, page: number) => ['adminAppNotifications', 'candidate', locale, candidateId, page] as const,
  candidateAll: ['adminAppNotifications', 'candidate'] as const,
};
