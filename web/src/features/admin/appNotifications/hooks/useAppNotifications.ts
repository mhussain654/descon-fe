import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminAppNotificationsClient } from '../../../../lib/admin-app-notifications-client';
import type {
  AdminAppNotificationsError,
  AppAnnouncement,
  AppAnnouncementAudience,
  AppAnnouncementPage,
  AppAnnouncementRecipientPage,
  AppNotificationSetting,
  CandidateAppNotificationPage,
  SendAppAnnouncementInput,
} from '../../../../lib/admin-app-notifications-client';
import { adminAppNotificationsQueries } from '../../../../../../shared/queryKeys/adminAppNotificationsQueries';

export function useAppNotificationSetting() {
  const { language } = useLanguage();
  return useQuery<AppNotificationSetting, AdminAppNotificationsError>({
    queryKey: adminAppNotificationsQueries.setting(language),
    queryFn: () => adminAppNotificationsClient.getSetting(),
  });
}

export function useUpdateAppNotificationSetting() {
  const { language } = useLanguage();
  const queryClient = useQueryClient();
  return useMutation<AppNotificationSetting, AdminAppNotificationsError, Partial<AppNotificationSetting>>({
    mutationFn: (changes) => adminAppNotificationsClient.updateSetting(changes),
    onSuccess: (setting) => queryClient.setQueryData(adminAppNotificationsQueries.setting(language), setting),
  });
}

export function useSentAppAnnouncements(page: number) {
  const { language } = useLanguage();
  return useQuery<AppAnnouncementPage, AdminAppNotificationsError>({
    queryKey: adminAppNotificationsQueries.list(language, page),
    queryFn: () => adminAppNotificationsClient.list(page),
    placeholderData: keepPreviousData,
  });
}

export function useAppAnnouncement(announcementId: string) {
  const { language } = useLanguage();
  return useQuery<AppAnnouncement, AdminAppNotificationsError>({
    queryKey: adminAppNotificationsQueries.detail(language, announcementId),
    queryFn: () => adminAppNotificationsClient.get(announcementId),
  });
}

export function useAppAnnouncementRecipients(announcementId: string, page: number) {
  const { language } = useLanguage();
  return useQuery<AppAnnouncementRecipientPage, AdminAppNotificationsError>({
    queryKey: adminAppNotificationsQueries.recipients(language, announcementId, page),
    queryFn: () => adminAppNotificationsClient.listRecipients(announcementId, page),
    placeholderData: keepPreviousData,
  });
}

export function useCandidateAppNotifications(candidateId: string, page: number) {
  const { language } = useLanguage();
  return useQuery<CandidateAppNotificationPage, AdminAppNotificationsError>({
    queryKey: adminAppNotificationsQueries.candidate(language, candidateId, page),
    queryFn: () => adminAppNotificationsClient.listForCandidate(candidateId, page),
    placeholderData: keepPreviousData,
  });
}

export function useCountRecipients() {
  return useMutation<number, AdminAppNotificationsError, AppAnnouncementAudience>({
    mutationFn: (audience) => adminAppNotificationsClient.countRecipients(audience),
  });
}

/** A fresh Idempotency-Key, minted each time the confirm dialog opens: a retry inside it never sends twice. */
export function newAnnouncementIdempotencyKey(): string {
  return `admin-app-announcement-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useSendAppAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation<AppAnnouncement, AdminAppNotificationsError, SendAppAnnouncementInput>({
    mutationFn: (input) => adminAppNotificationsClient.send(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminAppNotificationsQueries.listAll });
      queryClient.invalidateQueries({ queryKey: adminAppNotificationsQueries.candidateAll });
    },
  });
}
