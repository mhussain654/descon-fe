// Real AdminAppNotificationsClient (see ./types.ts for the endpoints). Goes
// through StaffAuthClient.authenticatedDataRequest, so a 422's message reaches
// the page. Sending carries the caller's Idempotency-Key.
import type { ApiClient, ApiError } from '../api-client';
import type { StaffAuthClient, StaffAuthError } from '../auth/staffTypes';
import { toStaffActorRef } from '../staffActors/staffActor';
import type {
  AdminAppNotificationsClient,
  AdminAppNotificationsError,
  AppAnnouncement,
  AppAnnouncementAudience,
  AppAnnouncementPage,
  AppAnnouncementRecipient,
  AppAnnouncementRecipientPage,
  AppNotificationSetting,
  CandidateAppNotification,
  CandidateAppNotificationPage,
  SendAppAnnouncementInput,
} from './types';

export interface AnnouncementResponse {
  id: string;
  title_en: string | null;
  title_ur: string | null;
  body_en: string | null;
  body_ur: string | null;
  audience: {
    country_code: string | null;
    workflow_stage_code: string | null;
    candidate: { id: string; full_name: string } | null;
    chosen_candidates?: boolean;
  };
  recipient_count: number;
  created_by: { id: string; role: string; name: string | null } | null;
  created_at: string;
}

export interface CandidateNotificationResponse {
  id: string;
  message_code: string;
  title: { en: string | null; ur: string | null };
  body: { en: string; ur: string };
  read: boolean;
  created_at: string;
}

function toCandidateNotification(data: CandidateNotificationResponse): CandidateAppNotification {
  return {
    id: data.id,
    fromStaff: data.message_code === 'announcement',
    title: { en: data.title?.en ?? '', ur: data.title?.ur ?? '' },
    body: data.body,
    read: data.read === true,
    createdAt: data.created_at,
  };
}

export interface RecipientResponse {
  id: string;
  candidate: { id: string; full_name: string; mobile_number: string; cnic: string };
  title: { en: string; ur: string };
  body: { en: string; ur: string };
  sent_at: string;
}

function toRecipient(data: RecipientResponse): AppAnnouncementRecipient {
  return {
    id: data.id,
    candidate: {
      id: data.candidate.id,
      fullName: data.candidate.full_name,
      mobileNumber: data.candidate.mobile_number,
      cnic: data.candidate.cnic,
    },
    title: data.title,
    body: data.body,
    sentAt: data.sent_at,
  };
}

export interface RealAdminAppNotificationsClientOptions {
  apiClient: ApiClient;
  staffAuthClient: StaffAuthClient;
  /** Read fresh on every call so a language switch is reflected immediately. */
  getLocale: () => 'en' | 'ur';
}

const PAGE_SIZE = 20;

export function toAnnouncement(data: AnnouncementResponse): AppAnnouncement {
  const candidate = data.audience?.candidate;
  return {
    id: data.id,
    titleEn: data.title_en ?? undefined,
    titleUr: data.title_ur ?? undefined,
    bodyEn: data.body_en ?? undefined,
    bodyUr: data.body_ur ?? undefined,
    audience: {
      countryCode: data.audience?.country_code ?? undefined,
      stageCode: data.audience?.workflow_stage_code ?? undefined,
      candidate: candidate ? { id: candidate.id, fullName: candidate.full_name } : undefined,
      chosenCandidates: data.audience?.chosen_candidates || undefined,
    },
    recipientCount: data.recipient_count,
    createdBy: toStaffActorRef(data.created_by),
    createdAt: data.created_at,
  };
}

/** Hand-picked candidates ignore the country and stage choices. */
function audienceBody({ countryCode, stageCode, candidateIds }: AppAnnouncementAudience) {
  if (candidateIds) return { candidate_ids: candidateIds };
  return {
    ...(countryCode ? { country_code: countryCode } : {}),
    ...(stageCode ? { workflow_stage_code: stageCode } : {}),
  };
}

function sendBody(input: SendAppAnnouncementInput) {
  return {
    app_announcement: {
      ...(input.titleEn ? { title_en: input.titleEn } : {}),
      ...(input.titleUr ? { title_ur: input.titleUr } : {}),
      ...(input.bodyEn ? { body_en: input.bodyEn } : {}),
      ...(input.bodyUr ? { body_ur: input.bodyUr } : {}),
      ...audienceBody(input),
    },
  };
}

/** A StaffAuthError (from authenticatedDataRequest's own refresh-and-retry path) has no `status`. */
function isStaffAuthError(error: unknown): error is StaffAuthError {
  return !!error && typeof error === 'object' && 'code' in error && !('status' in error);
}

export function toAppNotificationsError(error: unknown): AdminAppNotificationsError {
  if (isStaffAuthError(error)) {
    if (error.code === 'SESSION_EXPIRED' || error.code === 'NETWORK_ERROR' || error.code === 'OFFLINE') return { code: error.code };
    return { code: 'UNKNOWN' };
  }

  const apiError = error as ApiError;
  if (!apiError || typeof apiError !== 'object' || !('code' in apiError)) return { code: 'UNKNOWN' };
  if (apiError.code === 'OFFLINE') return { code: 'OFFLINE' };
  if (apiError.code === 'NETWORK_ERROR' || apiError.code === 'TIMEOUT') return { code: 'NETWORK_ERROR' };
  if (apiError.code === 'CANCELLED') return { code: 'UNKNOWN' };

  const message = apiError.message;
  if (apiError.status === 403) return { code: apiError.serverCode === 'inactive_account' ? 'INACTIVE_ACCOUNT' : 'FORBIDDEN', message };
  if (apiError.status === 409) return { code: 'IDEMPOTENCY_CONFLICT', message };
  if (apiError.status === 422) return { code: 'VALIDATION_FAILED', message };
  if (apiError.status >= 500) return { code: 'SERVER_ERROR' };
  return { code: 'UNKNOWN', message };
}

export function createAdminAppNotificationsClient(options: RealAdminAppNotificationsClientOptions): AdminAppNotificationsClient {
  const { apiClient, staffAuthClient, getLocale } = options;

  const headers = (token: string, extra: Record<string, string> = {}) => ({
    Authorization: `Bearer ${token}`,
    'X-Locale': getLocale(),
    ...extra,
  });

  async function guarded<T>(request: (token: string) => Promise<T>): Promise<NonNullable<T>> {
    try {
      const result = await staffAuthClient.authenticatedDataRequest(request);
      if (result === undefined || result === null) throw { code: 'UNKNOWN' };
      return result as NonNullable<T>;
    } catch (error) {
      throw toAppNotificationsError(error);
    }
  }

  type SettingResponse = { in_app_enabled: boolean; bell_enabled?: boolean; tab_enabled?: boolean };

  const toSetting = (data: SettingResponse): AppNotificationSetting => ({
    inAppEnabled: data.in_app_enabled === true,
    bellEnabled: data.bell_enabled !== false,
    tabEnabled: data.tab_enabled === true,
  });

  const settingBody = ({ inAppEnabled, bellEnabled, tabEnabled }: Partial<AppNotificationSetting>) => ({
    ...(inAppEnabled === undefined ? {} : { in_app_enabled: inAppEnabled }),
    ...(bellEnabled === undefined ? {} : { bell_enabled: bellEnabled }),
    ...(tabEnabled === undefined ? {} : { tab_enabled: tabEnabled }),
  });

  type Pagination = { page?: number; total_pages?: number };

  return {
    async listForCandidate(candidateId: string, page: number): Promise<CandidateAppNotificationPage> {
      const envelope = await guarded((token) =>
        apiClient.getWithMeta<CandidateNotificationResponse[]>(
          `/admin/candidates/${encodeURIComponent(candidateId)}/notifications?page[number]=${page}&page[size]=${PAGE_SIZE}`,
          { headers: headers(token) }
        )
      );
      const meta = (envelope.meta ?? {}) as { pagination?: Pagination; enabled?: boolean };
      return {
        notifications: Array.isArray(envelope.data) ? envelope.data.map(toCandidateNotification) : [],
        page: meta.pagination?.page ?? page,
        totalPages: meta.pagination?.total_pages ?? 1,
        inAppEnabled: meta.enabled === true,
      };
    },

    async getSetting() {
      return toSetting(
        await guarded((token) => apiClient.get<SettingResponse>('/admin/app_notification_setting', { headers: headers(token) }))
      );
    },

    async updateSetting(changes: Partial<AppNotificationSetting>) {
      return toSetting(
        await guarded((token) =>
          apiClient.patch<SettingResponse>(
            '/admin/app_notification_setting',
            { app_notification_setting: settingBody(changes) },
            { headers: headers(token) }
          )
        )
      );
    },

    async countRecipients(audience: AppAnnouncementAudience) {
      const data = await guarded((token) =>
        apiClient.post<{ recipient_count: number }>('/admin/app_announcement_audiences', { audience: audienceBody(audience) }, { headers: headers(token) })
      );
      return data.recipient_count;
    },

    async send(input: SendAppAnnouncementInput) {
      return toAnnouncement(
        await guarded((token) =>
          apiClient.post<AnnouncementResponse>('/admin/app_announcements', sendBody(input), {
            headers: headers(token, { 'Idempotency-Key': input.idempotencyKey }),
          })
        )
      );
    },

    async get(announcementId: string) {
      return toAnnouncement(
        await guarded((token) =>
          apiClient.get<AnnouncementResponse>(`/admin/app_announcements/${encodeURIComponent(announcementId)}`, {
            headers: headers(token),
          })
        )
      );
    },

    async listRecipients(announcementId: string, page: number): Promise<AppAnnouncementRecipientPage> {
      const envelope = await guarded((token) =>
        apiClient.getWithMeta<RecipientResponse[]>(
          `/admin/app_announcements/${encodeURIComponent(announcementId)}/recipients?page[number]=${page}&page[size]=${PAGE_SIZE}`,
          { headers: headers(token) }
        )
      );
      const pagination = ((envelope.meta ?? {}) as { pagination?: Pagination }).pagination;
      return {
        recipients: Array.isArray(envelope.data) ? envelope.data.map(toRecipient) : [],
        page: pagination?.page ?? page,
        totalPages: pagination?.total_pages ?? 1,
      };
    },

    async list(page: number): Promise<AppAnnouncementPage> {
      const envelope = await guarded((token) =>
        apiClient.getWithMeta<AnnouncementResponse[]>(`/admin/app_announcements?page[number]=${page}&page[size]=${PAGE_SIZE}`, {
          headers: headers(token),
        })
      );
      const pagination = ((envelope.meta ?? {}) as { pagination?: Pagination }).pagination;
      return {
        announcements: Array.isArray(envelope.data) ? envelope.data.map(toAnnouncement) : [],
        page: pagination?.page ?? page,
        totalPages: pagination?.total_pages ?? 1,
      };
    },
  };
}
