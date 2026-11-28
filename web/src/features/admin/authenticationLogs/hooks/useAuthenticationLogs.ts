import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { adminAuthenticationLogsClient } from '../../../../lib/admin-authentication-logs-client';
import { adminAuthenticationLogQueries } from '../../../../../../shared/queryKeys/adminAuthenticationLogQueries';
import type {
  AuthenticationLogError,
  CandidateSignIn,
  CandidateSignInDetail,
  CandidateSignInListQuery,
  SignInListResult,
  StaffSignIn,
  StaffSignInDetail,
  StaffSignInListQuery,
} from '../../../../../../shared/adminAuthenticationLogs/types';

/** One page of candidates' OTP and sign-in counts; `keepPreviousData` avoids a loading flash between pages and filters. */
export function useCandidateSignInList(query: CandidateSignInListQuery, enabled: boolean) {
  const { language } = useLanguage();
  return useQuery<SignInListResult<CandidateSignIn>, AuthenticationLogError>({
    queryKey: adminAuthenticationLogQueries.candidates(query, language),
    queryFn: () => adminAuthenticationLogsClient.listCandidates(query),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One page of staff accounts' sign-in counts. */
export function useStaffSignInList(query: StaffSignInListQuery, enabled: boolean) {
  const { language } = useLanguage();
  return useQuery<SignInListResult<StaffSignIn>, AuthenticationLogError>({
    queryKey: adminAuthenticationLogQueries.staff(query, language),
    queryFn: () => adminAuthenticationLogsClient.listStaff(query),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** A candidate's recent sign-ins and OTPs, fetched only while their history is open. */
export function useCandidateSignInDetail(id: string | null) {
  const { language } = useLanguage();
  return useQuery<CandidateSignInDetail, AuthenticationLogError>({
    queryKey: adminAuthenticationLogQueries.candidate(id ?? '', language),
    queryFn: () => adminAuthenticationLogsClient.getCandidate(id ?? ''),
    enabled: Boolean(id),
  });
}

/** A staff account's recent authentication events, fetched only while its history is open. */
export function useStaffSignInDetail(id: string | null) {
  const { language } = useLanguage();
  return useQuery<StaffSignInDetail, AuthenticationLogError>({
    queryKey: adminAuthenticationLogQueries.staffMember(id ?? '', language),
    queryFn: () => adminAuthenticationLogsClient.getStaff(id ?? ''),
    enabled: Boolean(id),
  });
}
