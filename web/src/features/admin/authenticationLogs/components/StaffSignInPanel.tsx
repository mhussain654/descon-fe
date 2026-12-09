import { useCallback, useState } from 'react';
import { Badge, Button, Card, DataTable, EmptyState, Input, type DataTableColumn } from '../../../../design-system';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { formatNumber } from '../../../../../../shared/i18n/locale';
import { STAFF_ROLE_LABEL_KEYS, isKnownStaffRole } from '../../../../../../shared/auth/staffTypes';
import {
  STAFF_SIGN_IN_SORTS,
  type SortValue,
  type StaffSignIn,
  type StaffSignInListQuery,
  type StaffSignInSortField,
} from '../../../../../../shared/adminAuthenticationLogs/types';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { useDebouncedUrlFilter } from '../../documentReviews/hooks/useDebouncedUrlFilter';
import { useStaffSignInList } from '../hooks/useAuthenticationLogs';
import { StaffHistoryDialog } from './SignInHistoryDialogs';
import { formatActivityTime, ListPagination, QueryStatus, type Translate } from './signInListParts';
import { ListFilterHeader } from '../../shared/ListFilterHeader';

const SORT_LABEL_KEYS: Record<SortValue<StaffSignInSortField>, TranslationKey> = {
  '-last_login_at': 'adminAuthLogsSortLastLogin',
  '-last_seen_at': 'adminAuthLogsSortLastActive',
  '-login_count': 'adminAuthLogsSortMostLogins',
  email: 'adminAuthLogsSortEmail',
};

interface StaffSignInPanelProps {
  query: StaffSignInListQuery;
  onQueryChange: (query: StaffSignInListQuery) => void;
}

/** Staff tab: sign-ins, last sign-in, last activity and wrong passwords since the last sign-in per staff account, with a history dialog per row. */
export function StaffSignInPanel({ query, onQueryChange }: StaffSignInPanelProps) {
  const { t, language } = useLanguage();
  const list = useStaffSignInList(query, true);
  const [openStaff, setOpenStaff] = useState<StaffSignIn | null>(null);

  const update = useCallback(
    (patch: Partial<StaffSignInListQuery>) => onQueryChange({ ...query, ...patch, page: undefined }),
    [onQueryChange, query]
  );
  const [searchDraft, setSearchDraft] = useDebouncedUrlFilter(query.search ?? '', (value) => update({ search: value || undefined }));
  const count = (value: number) => formatNumber(value, language);

  const columns: DataTableColumn<StaffSignIn>[] = [
    {
      key: 'staff',
      header: t('adminAuthLogsColumnStaff'),
      render: (row) => (
        <div className="min-w-0">
          <p className="break-all font-medium text-text-primary" dir="ltr">{row.email}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            <Badge tone="neutral">{t(isKnownStaffRole(row.role) ? STAFF_ROLE_LABEL_KEYS[row.role] : 'adminAuthLogsUnknownRole')}</Badge>
            <StaffStateBadges row={row} t={t} />
          </div>
        </div>
      ),
    },
    { key: 'logins', header: t('adminAuthLogsColumnLogins'), render: (row) => count(row.loginCount) },
    { key: 'lastLogin', header: t('adminAuthLogsColumnLastLogin'), render: (row) => formatActivityTime(row.lastLoginAt, language, t) },
    { key: 'lastActive', header: t('adminAuthLogsColumnLastActive'), render: (row) => formatActivityTime(row.lastSeenAt, language, t) },
    { key: 'failed', header: t('adminAuthLogsColumnWrongPasswords'), render: (row) => count(row.failedAttempts) },
    {
      key: 'history',
      header: t('adminAuthLogsColumnHistory'),
      render: (row) => (
        <Button variant="outline" size="sm" onClick={() => setOpenStaff(row)} aria-label={`${t('adminAuthLogsViewHistory')}: ${row.email}`}>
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
          description={t('adminAuthLogsStaffHelp')}
          sort={{
            label: t('adminListSortLabel'),
            value: query.sort ?? '-last_login_at',
            options: STAFF_SIGN_IN_SORTS.map((sort) => ({ value: sort, label: t(SORT_LABEL_KEYS[sort]) })),
            onChange: (value) => update({ sort: value as SortValue<StaffSignInSortField> }),
          }}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label={t('adminAuthLogsSearchLabel')}
            placeholder={t('adminAuthLogsStaffSearchPlaceholder')}
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
        </div>
        {list.data ? (
          <p className="mt-4 text-sm text-text-secondary">
            {t('adminAuthLogsTotalStaff')}: <span className="font-semibold text-text-primary">{count(list.data.pagination.totalCount)}</span>
          </p>
        ) : null}
      </Card>

      <QueryStatus query={list} t={t}>
        {(result) => (
          <>
            <DataTable
              columns={columns}
              rows={result.items}
              getRowId={(row) => row.id}
              emptyState={
                <EmptyState
                  title={query.search ? t('adminAuthLogsEmptyFilteredTitle') : t('adminAuthLogsEmptyStaffTitle')}
                  description={query.search ? t('adminAuthLogsEmptyFilteredDescription') : t('adminAuthLogsEmptyStaffDescription')}
                />
              }
            />
            <ListPagination result={result} onPageChange={(page) => onQueryChange({ ...query, page })} t={t} />
          </>
        )}
      </QueryStatus>

      <StaffHistoryDialog staff={openStaff} onClose={() => setOpenStaff(null)} />
    </div>
  );
}

export function StaffStateBadges({ row, t }: { row: StaffSignIn; t: Translate }) {
  return (
    <>
      {row.locked ? <Badge tone="danger">{t('adminAuthLogsLocked')}</Badge> : null}
      {row.staffState === 'suspended' ? <Badge tone="warning">{t('adminAuthLogsSuspended')}</Badge> : null}
      {row.staffState === 'invited' ? <Badge tone="info">{t('adminAuthLogsInvited')}</Badge> : null}
    </>
  );
}
