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

/** The pop-up shown before Android's notification question, as the server words it. */
export interface PushPrompt {
  /** False: no pop-up, ask Android straight away. */
  show: boolean;
  /** An empty string means the server gave none: the app uses its built-in wording. */
  title: LocalizedText;
  body: LocalizedText;
}

export interface CandidateNotificationList {
  /** Missing from a server that does not send it: the app shows its built-in pop-up. */
  pushPrompt?: PushPrompt;
  /** False while staff have notifications switched off. */
  enabled: boolean;
  /** Whether the app shows the bell at the top of its tab pages. Developers set it in the admin. */
  showBell: boolean;
  /** Whether the app shows the notifications tab in its bottom bar. Developers set it in the admin. */
  showTab: boolean;
  items: CandidateNotification[];
  /** All unread notifications, not only the ones in `items`. */
  unreadCount: number;
}

export interface CandidateNotificationsClient {
  list(accessToken: string): Promise<CandidateNotificationList>;
  markRead(accessToken: string, id: string): Promise<void>;
  markAllRead(accessToken: string): Promise<void>;
  /** Tells the server where to send this phone's push notifications, through which platform and in which language. */
  registerPushDevice(accessToken: string, token: string, platform: 'android' | 'ios', locale: 'en' | 'ur'): Promise<void>;
}
