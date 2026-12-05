import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Card, DataTable, EmptyState, Input, Select, type DataTableColumn } from '../../../../design-system';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { displayRegistrationNumber } from '../../../../../../shared/registrationNumber';
import {
  CANDIDATE_SIGN_IN_ACTIVITIES,
  CANDIDATE_SIGN_IN_SORTS,
  type CandidateSignIn,
  type CandidateSignInActivity,
  type CandidateSignInListQuery,
  type CandidateSignInSortField,
  type SortValue,
} from '../../../../../../shared/adminAuthenticationLogs/types';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useDebouncedUrlFilter } from '../../documentReviews/hooks/useDebouncedUrlFilter';
import { useCandidateSignInList } from '../hooks/useAuthenticationLogs';
import { CandidateHistoryDialog } from './SignInHistoryDialogs';
import { formatActivityTime, ListPagination, QueryStatus } from './signInListParts';
import { ListFilterHeader } from '../../shared/ListFilterHeader';
import { DateRangeField } from '../../shared/DateRangeField';
import { ExportCsvButton } from '../../exports/ExportCsvButton';
import { adminAuthenticationLogsClient } from '../../../../lib/admin-authentication-logs-client';

const ACTIVITY_LABEL_KEYS: Record<CandidateSignInActivity, TranslationKey> = {
  signed_in: 'adminAuthLogsActivitySignedIn',
  signed_out: 'adminAuthLogsActivitySignedOut',
  never_signed_in: 'adminAuthLogsActivityNeverSignedIn',
};

const SORT_LABEL_KEYS: Record<SortValue<CandidateSignInSortField>, TranslationKey> = {
  '-last_login_at': 'adminAuthLogsSortLastLogin',
  '-last_seen_at': 'adminAuthLogsSortLastUsed',
  '-login_count': 'adminAuthLogsSortMostLogins',
  '-otp_count': 'adminAuthLogsSortMostOtps',
  full_name: 'adminAuthLogsSortName',
};

interface CandidateSignInPanelProps {
  query: CandidateSignInListQuery;
  onQueryChange: (query: CandidateSignInListQuery) => void;
}

/** Candidates tab: OTPs sent, sign-ins, last sign-in and last app use per candidate, with a history dialog per row. */
export function CandidateSignInPanel({ query, onQueryChange }: CandidateSignInPanelProps) {
  const { t, language } = useLanguage();
  const list = useCandidateSignInList(query, true);
  const [openCandidate, setOpenCandidate] = useState<CandidateSignIn | null>(null);

  const update = useCallback(
    (patch: Partial<CandidateSignInListQuery>) => onQueryChange({ ...query, ...patch, page: undefined }),
    [onQueryChange, query]
  );
  const [searchDraft, setSearchDraft] = useDebouncedUrlFilter(query.search ?? '', (value) => update({ search: value || undefined }));
  const hasActiveFilters = Boolean(query.search || query.activity || query.lastSeenFrom || query.lastSeenTo);
  const count = (value: number) => formatNumber(value, language);

  const columns: DataTableColumn<CandidateSignIn>[] = [
    {
      key: 'candidate',
      header: t('adminAuthLogsColumnCandidate'),
      render: (row) => (
        <div className="min-w-0">
          <Link to={`/admin/candidates/${encodeURIComponent(row.id)}`} className="font-medium text-brand hover:underline">
            {row.fullName}
          </Link>
          <p className="text-xs text-text-tertiary" dir="ltr">
            {displayRegistrationNumber(row.registrationNumber) || t('adminCandidateRegistrationNumberNotSet')} · {row.cnic}
          </p>
          {row.storeReviewAccount || !row.active ? (
            <div className="mt-1 flex flex-wrap gap-1">
              {row.storeReviewAccount ? <Badge tone="info">{t('adminAuthLogsStoreReviewAccount')}</Badge> : null}
              {!row.active ? <Badge tone="neutral">{t('adminAuthLogsInactive')}</Badge> : null}
            </div>
          ) : null}
        </div>
      ),
    },
    { key: 'otps', header: t('adminAuthLogsColumnOtpsSent'), render: (row) => count(row.otpCount) },
    { key: 'logins', header: t('adminAuthLogsColumnLogins'), render: (row) => count(row.loginCount) },
    { key: 'lastLogin', header: t('adminAuthLogsColumnLastLogin'), render: (row) => formatActivityTime(row.lastLoginAt, language, t) },
    { key: 'lastUsed', header: t('adminAuthLogsColumnLastUsedApp'), render: (row) => formatActivityTime(row.lastSeenAt, language, t) },
    {
      key: 'history',
      header: t('adminAuthLogsColumnHistory'),
      render: (row) => (
        <Button variant="outline" size="sm" onClick={() => setOpenCandidate(row)} aria-label={`${t('adminAuthLogsViewHistory')}: ${row.fullName}`}>
          {t('adminAuthLogsViewHistory')}
        </Button>
      ),
    },
  ];

  return (
    <div>
      <Card noPadding className="mb-5 p-4 sm:p-5">
        <ListFilterHeader
          title={t('adminCandidateListFilterTitle')}
          description={t('adminAuthLogsCandidatesHelp')}
          sort={{
            label: t('adminListSortLabel'),
            value: query.sort ?? '-last_login_at',
            options: CANDIDATE_SIGN_IN_SORTS.map((sort) => ({ value: sort, label: t(SORT_LABEL_KEYS[sort]) })),
            onChange: (value) => update({ sort: value as SortValue<CandidateSignInSortField> }),
          }}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            label={t('adminAuthLogsSearchLabel')}
            placeholder={t('adminAuthLogsCandidateSearchPlaceholder')}
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          <Select
            label={t('adminAuthLogsActivityLabel')}
            value={query.activity ?? ''}
            onChange={(event) => update({ activity: (event.target.value || undefined) as CandidateSignInActivity | undefined })}
            options={[
              { value: '', label: t('adminAuthLogsActivityAll') },
              ...CANDIDATE_SIGN_IN_ACTIVITIES.map((activity) => ({ value: activity, label: t(ACTIVITY_LABEL_KEYS[activity]) })),
            ]}
          />
          <DateRangeField
            label={t('adminAuthLogsColumnLastUsedApp')}
            fromLabel={t('adminAuthLogsLastUsedFrom')}
            toLabel={t('adminAuthLogsLastUsedTo')}
            value={{ from: query.lastSeenFrom, to: query.lastSeenTo }}
            onChange={(patch) => update('from' in patch ? { lastSeenFrom: patch.from } : { lastSeenTo: patch.to })}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {list.data ? (
            <p className="text-sm text-text-secondary">
              {t('adminAuthLogsTotalCandidates')}: <span className="font-semibold text-text-primary">{count(list.data.pagination.totalCount)}</span>
            </p>
          ) : (
            <span />
          )}
          {hasActiveFilters ? (
            <button type="button" onClick={() => onQueryChange({})} className="text-sm font-medium text-brand hover:underline">
              {t('adminAuthLogsClearFilters')}
            </button>
          ) : null}
        </div>
      </Card>

      <div className="mb-3 flex justify-end">
        <ExportCsvButton download={() => adminAuthenticationLogsClient.exportCandidates(query)} disabled={!list.data?.pagination.totalCount} />
      </div>

      <QueryStatus query={list} t={t}>
        {(result) => (
          <>
            <DataTable
              columns={columns}
              rows={result.items}
              getRowId={(row) => row.id}
              emptyState={
                <EmptyState
                  title={hasActiveFilters ? t('adminAuthLogsEmptyFilteredTitle') : t('adminAuthLogsEmptyCandidatesTitle')}
                  description={hasActiveFilters ? t('adminAuthLogsEmptyFilteredDescription') : t('adminAuthLogsEmptyCandidatesDescription')}
                />
              }
            />
            <ListPagination result={result} onPageChange={(page) => onQueryChange({ ...query, page })} t={t} />
          </>
        )}
      </QueryStatus>

      <CandidateHistoryDialog candidate={openCandidate} onClose={() => setOpenCandidate(null)} />
    </div>
  );
}
