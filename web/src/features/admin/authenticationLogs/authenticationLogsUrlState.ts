import {
  CANDIDATE_SIGN_IN_ACTIVITIES,
  CANDIDATE_SIGN_IN_SORTS,
  STAFF_SIGN_IN_SORTS,
  type CandidateSignInActivity,
  type CandidateSignInListQuery,
  type StaffSignInListQuery,
} from '../../../../../shared/adminAuthenticationLogs/types';

export type AuthenticationLogTab = 'candidates' | 'staff';

export interface AuthenticationLogUrlState {
  tab: AuthenticationLogTab;
  candidates: CandidateSignInListQuery;
  staff: StaffSignInListQuery;
}

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | undefined {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

/** Reads the open tab and its search, filter, sort and page from the URL, dropping anything malformed. */
export function readAuthenticationLogState(params: URLSearchParams): AuthenticationLogUrlState {
  const tab: AuthenticationLogTab = params.get('tab') === 'staff' ? 'staff' : 'candidates';
  const pageNumber = Number(params.get('page'));
  const page = Number.isInteger(pageNumber) && pageNumber > 1 ? pageNumber : undefined;
  const search = params.get('q')?.trim() || undefined;
  const sort = params.get('sort');

  return {
    tab,
    candidates:
      tab === 'candidates'
        ? {
            search,
            activity: pick<CandidateSignInActivity>(params.get('activity'), CANDIDATE_SIGN_IN_ACTIVITIES),
            sort: pick(sort, CANDIDATE_SIGN_IN_SORTS),
            page,
          }
        : {},
    staff: tab === 'staff' ? { search, sort: pick(sort, STAFF_SIGN_IN_SORTS), page } : {},
  };
}

/** Writes one tab's state back to the URL; the candidates tab is the default and leaves `tab` out. */
export function writeAuthenticationLogState(
  tab: AuthenticationLogTab,
  query: CandidateSignInListQuery | StaffSignInListQuery
): URLSearchParams {
  const params = new URLSearchParams();
  if (tab === 'staff') params.set('tab', 'staff');
  if (query.search) params.set('q', query.search);
  if ('activity' in query && query.activity) params.set('activity', query.activity);
  if (query.sort) params.set('sort', query.sort);
  if (query.page && query.page > 1) params.set('page', String(query.page));
  return params;
}
