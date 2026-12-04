import type { NotificationTarget } from '../../../../../shared/candidateNotifications/types';

/** The screen each notification opens, from the in-app list and from a tapped push notification. */
export const TARGET_ROUTES: Record<
  Exclude<NotificationTarget, 'none'>,
  '/(tabs)/documents' | '/payment' | '/(tabs)/status'
> = {
  documents: '/(tabs)/documents',
  payment: '/payment',
  status: '/(tabs)/status',
};
