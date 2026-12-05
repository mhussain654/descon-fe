// The admin Notifications page (developers by default, `manage_app_notifications`):
// the candidate app's notification switch and messages staff send to the app.
//   GET/PATCH /api/v1/admin/app_notification_setting
//   GET/POST  /api/v1/admin/app_announcements
//   GET       /api/v1/admin/app_announcements/{id}
//   GET       /api/v1/admin/app_announcements/{id}/recipients
//   GET       /api/v1/admin/candidates/{candidate_id}/notifications
//   POST      /api/v1/admin/app_announcement_audiences
import type { StaffActorRef } from '../staffActors/staffActor';

export const APP_ANNOUNCEMENT_LIMITS = { title: 80, body: 500, chosenCandidates: 100 } as const;

export interface AppNotificationSetting {
  /** Notifications are on at all. */
  inAppEnabled: boolean;
  /** While on: the app shows the bell at the top of its tab pages. */
  bellEnabled: boolean;
  /** While on: the app shows a notifications tab in its bottom bar. */
  tabEnabled: boolean;
}

/** Who a message is for: everyone (optionally narrowed), or candidates picked by hand. */
export interface AppAnnouncementAudience {
  countryCode?: string;
  stageCode?: string;
  /** An empty list means nobody, never everyone. */
  candidateIds?: string[];
}

/** At least one of `bodyEn` and `bodyUr`; a title needs the message in the same language. */
export interface SendAppAnnouncementInput extends AppAnnouncementAudience {
  titleEn?: string;
  titleUr?: string;
  bodyEn?: string;
  bodyUr?: string;
  idempotencyKey: string;
}

export interface AppAnnouncement {
  id: string;
  titleEn?: string;
  titleUr?: string;
  bodyEn?: string;
  bodyUr?: string;
  /** `candidate` when it went to one person; `chosenCandidates` when several were picked by hand. */
  audience: {
    countryCode?: string;
    stageCode?: string;
    candidate?: { id: string; fullName: string };
    chosenCandidates?: boolean;
  };
  recipientCount: number;
  createdBy?: StaffActorRef;
  createdAt: string;
}

export interface AppAnnouncementPage {
  announcements: AppAnnouncement[];
  page: number;
  totalPages: number;
}

/** One candidate a sent message reached, with the wording saved for them. */
export interface AppAnnouncementRecipient {
  id: string;
  candidate: { id: string; fullName: string; mobileNumber: string; cnic: string };
  title: { en: string; ur: string };
  body: { en: string; ur: string };
  sentAt: string;
}

export interface AppAnnouncementRecipientPage {
  recipients: AppAnnouncementRecipient[];
  page: number;
  totalPages: number;
}

/** One entry of a candidate's in-app list, as the candidate page shows it. A title may be empty. */
export interface CandidateAppNotification {
  id: string;
  /** True for a message staff wrote; false for an automatic progress update. */
  fromStaff: boolean;
  title: { en: string; ur: string };
  body: { en: string; ur: string };
  read: boolean;
  createdAt: string;
}

export interface CandidateAppNotificationPage {
  notifications: CandidateAppNotification[];
  page: number;
  totalPages: number;
  /** False while notifications are switched off, so the candidate cannot see them. */
  inAppEnabled: boolean;
}

export type AdminAppNotificationsErrorCode =
  | 'FORBIDDEN'
  | 'INACTIVE_ACCOUNT'
  | 'SESSION_EXPIRED'
  | 'VALIDATION_FAILED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'NETWORK_ERROR'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface AdminAppNotificationsError {
  code: AdminAppNotificationsErrorCode;
  message?: string;
}

export interface AdminAppNotificationsClient {
  getSetting(): Promise<AppNotificationSetting>;
  /** Changes only the switches given. */
  updateSetting(changes: Partial<AppNotificationSetting>): Promise<AppNotificationSetting>;
  countRecipients(audience: AppAnnouncementAudience): Promise<number>;
  send(input: SendAppAnnouncementInput): Promise<AppAnnouncement>;
  get(announcementId: string): Promise<AppAnnouncement>;
  list(page: number): Promise<AppAnnouncementPage>;
  listRecipients(announcementId: string, page: number): Promise<AppAnnouncementRecipientPage>;
  listForCandidate(candidateId: string, page: number): Promise<CandidateAppNotificationPage>;
}
