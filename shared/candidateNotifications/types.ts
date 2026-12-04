/** The screen a notification opens; 'none' (a staff-written message) just marks it read. */
export type NotificationTarget = 'documents' | 'payment' | 'status' | 'none';

export interface LocalizedText {
  en: string;
  ur: string;
}

export interface CandidateNotification {
  id: string;
  messageCode: string;
  target: NotificationTarget;
  /** Empty for a staff message sent without a title: the app shows the message alone. */
  title: LocalizedText;
  body: LocalizedText;
  read: boolean;
  createdAt: string;
}

export interface CandidateNotificationList {
  /** False while staff have notifications switched off: the app shows no bell. */
  enabled: boolean;
  items: CandidateNotification[];
  /** All unread notifications, not only the ones in `items`. */
  unreadCount: number;
}

export interface CandidateNotificationsClient {
  list(accessToken: string): Promise<CandidateNotificationList>;
  markRead(accessToken: string, id: string): Promise<void>;
  markAllRead(accessToken: string): Promise<void>;
  /** Tells the server where to send this phone's push notifications (Android only). */
  registerPushDevice(accessToken: string, token: string): Promise<void>;
}
