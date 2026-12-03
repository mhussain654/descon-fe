import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../../contexts/AuthContext';
import { candidateNotificationsClient } from '../../../../lib/candidate-notifications-client';
import type { CandidateNotificationList } from '../../../../../../shared/candidateNotifications/types';
import type { ApiError } from '../../../../lib/api-client';

/** The candidate's notifications, shared by the Home bell and the list screen. Both languages come in one answer. */
export function useCandidateNotifications() {
  const { session, status, getAccessToken } = useAuth();

  return useQuery<CandidateNotificationList, ApiError>({
    queryKey: ['candidate', 'notifications', session?.candidateId ?? 'anonymous'],
    queryFn: async () => candidateNotificationsClient.list(await getAccessToken()),
    enabled: status === 'authenticated' && !!session,
    retry: false,
    refetchOnWindowFocus: true,
  });
}

/** Marks one notification (by id) or, with no id, all of them as read, then reloads the list. */
export function useMarkNotificationsRead() {
  const { getAccessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation<void, ApiError, string | undefined>({
    mutationFn: async (id) => {
      const token = await getAccessToken();
      await (id ? candidateNotificationsClient.markRead(token, id) : candidateNotificationsClient.markAllRead(token));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['candidate', 'notifications'] }),
  });
}
