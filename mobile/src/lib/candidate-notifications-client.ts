import { createCandidateNotificationsClient } from '../../../shared/candidateNotifications/realCandidateNotificationsClient';
import { apiClient } from './api-client';

export const candidateNotificationsClient = createCandidateNotificationsClient({ apiClient });
