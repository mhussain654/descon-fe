// Real CandidateNotificationsClient, calling the backend documented in
// descon-be's openapi.yaml:
//   GET  /api/v1/candidate/notifications
//   POST /api/v1/candidate/notifications/{notification_id}/read
//   POST /api/v1/candidate/notification_reads
//   PUT  /api/v1/candidate/push_device
import type { ApiClient } from '../api-client';
import type { CandidateNotification, CandidateNotificationsClient, NotificationTarget } from './types';

interface NotificationResponse {
  id: string;
  message_code: string;
  target: string;
  /** Null for a staff message sent without a title. */
  title: { en: string | null; ur: string | null };
  body: { en: string; ur: string };
  read: boolean;
  created_at: string;
}

/** The newest notifications shown in the app; a candidate's whole journey creates fewer. */
const PAGE_SIZE = 50;
const KNOWN_TARGETS = new Set<string>(['documents', 'payment', 'status', 'none']);

function toNotification(raw: NotificationResponse): CandidateNotification {
  return {
    id: raw.id,
    messageCode: raw.message_code,
    // A screen this app version does not know opens the journey instead.
    target: KNOWN_TARGETS.has(raw.target) ? (raw.target as NotificationTarget) : 'status',
    title: { en: raw.title.en ?? '', ur: raw.title.ur ?? '' },
    body: raw.body,
    read: raw.read,
    createdAt: raw.created_at,
  };
}

export function createCandidateNotificationsClient({ apiClient }: { apiClient: ApiClient }): CandidateNotificationsClient {
  const authorized = (accessToken: string) => ({ headers: { Authorization: `Bearer ${accessToken}` } });

  return {
    async list(accessToken) {
      const { data, meta } = await apiClient.getWithMeta<NotificationResponse[]>(
        `/candidate/notifications?page[size]=${PAGE_SIZE}`,
        authorized(accessToken)
      );
      const unread = meta?.unread_count;
      return {
        enabled: meta?.enabled === true,
        items: (data ?? []).map(toNotification),
        unreadCount: typeof unread === 'number' ? unread : 0,
      };
    },
    async markRead(accessToken, id) {
      await apiClient.post(`/candidate/notifications/${encodeURIComponent(id)}/read`, undefined, authorized(accessToken));
    },
    async markAllRead(accessToken) {
      await apiClient.post('/candidate/notification_reads', undefined, authorized(accessToken));
    },
    async registerPushDevice(accessToken, token, locale) {
      await apiClient.put('/candidate/push_device', { push_device: { token, platform: 'android', locale } }, authorized(accessToken));
    },
  };
}
