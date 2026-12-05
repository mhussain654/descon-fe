import { useRouter } from 'expo-router';
import { RequireAuth } from '../features/auth/RequireAuth';
import { NotificationsScreen } from '../features/candidate/notifications/NotificationsScreen';

/** Opened from the Home bell, or by tapping a push. */
export default function NotificationsRoute() {
  const router = useRouter();
  return <RequireAuth><NotificationsScreen onBack={() => router.back()} /></RequireAuth>;
}
