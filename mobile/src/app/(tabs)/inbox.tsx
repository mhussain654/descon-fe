import { useRefetchOnFocus } from '../../hooks/useRefetchOnFocus';
import { useCandidateNotifications } from '../../features/candidate/notifications/hooks/useCandidateNotifications';
import { NotificationsScreen } from '../../features/candidate/notifications/NotificationsScreen';

/** The bottom-bar tab, shown only when developers switch it on (see the tab layout). */
export default function NotificationsTab() {
  const query = useCandidateNotifications();
  useRefetchOnFocus(query.refetch, query.isFetching);
  return <NotificationsScreen />;
}
