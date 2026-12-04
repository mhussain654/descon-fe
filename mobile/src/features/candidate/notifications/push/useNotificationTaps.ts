import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useMarkNotificationsRead } from '../hooks/useCandidateNotifications';
import { TARGET_ROUTES } from '../targetRoutes';
import type { PushModule } from './loadPushModule';

/** Screens that redirect on their own: opening a notification there would be overwritten. */
const ENTRY_PATHS = new Set(['/', '/welcome', '/login', '/consent']);

interface Tap {
  notificationId: string;
  target: string;
}

type TapResponse = NonNullable<ReturnType<PushModule['getLastNotificationResponse']>>;

/**
 * Shows push notifications that arrive while the app is open, and opens the
 * right screen when one is tapped (including the tap that started the app).
 * Either way the app's data is reloaded, so the screen matches the message.
 */
export function useNotificationTaps(push: PushModule): void {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { mutate: markRead } = useMarkNotificationsRead();
  const [tap, setTap] = useState<Tap | null>(null);
  const handled = useRef(new Set<string>());

  useEffect(() => {
    push.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });

    const accept = (response: TapResponse) => {
      const { identifier, content } = response.notification.request;
      const data = content.data as { notification_id?: unknown; target?: unknown } | null | undefined;
      if (typeof data?.notification_id !== 'string' || handled.current.has(identifier)) return;
      handled.current.add(identifier);
      // So the same tap is not opened again the next time the app starts.
      push.clearLastNotificationResponse();
      setTap({ notificationId: data.notification_id, target: String(data.target ?? '') });
    };

    const taps = push.addNotificationResponseReceivedListener(accept);
    const arrivals = push.addNotificationReceivedListener(() => {
      void queryClient.invalidateQueries();
    });
    const startingTap = push.getLastNotificationResponse();
    if (startingTap) accept(startingTap);

    return () => {
      taps.remove();
      arrivals.remove();
    };
  }, [push, queryClient]);

  useEffect(() => {
    if (!tap || ENTRY_PATHS.has(pathname)) return;

    setTap(null);
    void queryClient.invalidateQueries();
    markRead(tap.notificationId);
    // A staff-written message has no screen of its own: show it in the list.
    if (tap.target === 'none') router.push('/notifications');
    else router.push(TARGET_ROUTES[tap.target as keyof typeof TARGET_ROUTES] ?? TARGET_ROUTES.status);
  }, [tap, pathname, router, queryClient, markRead]);
}
