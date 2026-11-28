import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminCandidateOtpsClient } from '../../../../lib/admin-candidate-otps-client';
import { adminCandidateOtpQueries } from '../../../../../../shared/queryKeys/adminCandidateOtpQueries';
import type { Language } from '../../../../../../shared/i18n/translations';
import type { AdminCandidateOtpError, CandidateOtpOverview, SentCandidateOtp } from '../../../../../../shared/adminCandidateOtps/types';

/** The sign-in codes sent to this candidate, their language and the sender a new code comes from. */
export function useCandidateOtpOverview(candidateId: string) {
  return useQuery<CandidateOtpOverview, AdminCandidateOtpError>({
    queryKey: adminCandidateOtpQueries.overview(candidateId),
    queryFn: () => adminCandidateOtpsClient.getOverview(candidateId),
  });
}

/**
 * Sends a new code. Never retried: every call creates a code. The returned
 * code lives only in the caller's state, never in the query cache.
 */
export function useSendCandidateOtp(candidateId: string) {
  const queryClient = useQueryClient();

  return useMutation<SentCandidateOtp, AdminCandidateOtpError, Language>({
    mutationFn: (locale) => adminCandidateOtpsClient.send(candidateId, locale),
    retry: false,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminCandidateOtpQueries.overview(candidateId) }),
  });
}
