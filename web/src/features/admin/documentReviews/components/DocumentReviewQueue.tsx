import { useCallback, useEffect, useMemo, useState } from 'react';
import { RegisteredDateRangeInputs } from '../../shared/RegisteredDateRangeInputs';
import { Clock } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import {
  Badge,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  FilterChip,
  ForbiddenState,
  Input,
  LoadingState,
  OfflineState,
  Pagination,
  RetryBanner,
  type DataTableColumn,
} from '../../../../design-system';
import { formatDate } from '../../../../../../shared/i18n/locale';
import { ADMIN_DOCUMENT_REVIEW_ERROR_KEYS } from '../../../../../../shared/adminDocumentReviews/errorMessages';
import { referenceDisplayName } from '../../../../../../shared/adminDocumentReviews/formatting';
import {
  CategoryDonutChart,
  DOCUMENT_REVIEW_ROW_STYLE,
} from '../../reports/components/ReportCharts';
import {
  FILTERABLE_QUEUE_STATUSES,
  QUEUE_STATUS_FILTER_ONLY_KEYS,
  QUEUE_STATUS_FILTER_ONLY_TONES,
  REVIEW_STATE_KEYS,
  REVIEW_STATE_TONES,
} from '../../../../../../shared/adminDocumentReviews/statusLabels';
import type {
  DocumentReviewQueueFilters,
  DocumentReviewQueueItem,
  DocumentReviewQueuePage,
  DocumentReviewQueueSummary,
  QueueStatusFilter,
} from '../../../../../../shared/adminDocumentReviews/types';

/** Merges the 4 review-state labels/tones with the 3 filter-only ones (rejected/expired_pcc/near_expiry_pcc) so every chip in FILTERABLE_QUEUE_STATUSES has a label and tone. */
const QUEUE_STATUS_KEYS = { ...REVIEW_STATE_KEYS, ...QUEUE_STATUS_FILTER_ONLY_KEYS } as Record<QueueStatusFilter, string>;
const QUEUE_STATUS_TONES = { ...REVIEW_STATE_TONES, ...QUEUE_STATUS_FILTER_ONLY_TONES } as Record<
  QueueStatusFilter,
  (typeof REVIEW_STATE_TONES)[keyof typeof REVIEW_STATE_TONES]
>;

const SUMMARY_ROWS: {
  key: keyof DocumentReviewQueueSummary;
  labelKey: string;
  status: QueueStatusFilter;
}[] = [
  { key: 'pendingReview', labelKey: 'candidateDocumentsStatusPendingReview', status: 'pending_review' },
  { key: 'partiallyReviewed', labelKey: 'adminReviewStatePartiallyReviewed', status: 'partially_reviewed' },
  { key: 'rejected', labelKey: 'rejected', status: 'rejected' },
  { key: 'expiredPcc', labelKey: 'candidateDocumentsPccExpired', status: 'expired_pcc' },
  { key: 'verified', labelKey: 'verified', status: 'verified' },
];
const SUMMARY_CARD_STYLE = {
  brand: 'border-t-brand bg-brand-subtle/55 text-brand',
  success: 'border-t-success bg-success-subtle/65 text-success-emphasis',
  warning: 'border-t-warning bg-warning-subtle/70 text-warning-emphasis',
  danger: 'border-t-danger bg-danger-subtle/65 text-danger-emphasis',
  info: 'border-t-info bg-info-subtle/65 text-info-emphasis',
  neutral: 'border-t-text-tertiary bg-surface-sunken text-text-secondary',
} as const;
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { datetimeLocalValueToIso, isoToDatetimeLocalValue } from '../dateTimeLocalInput';
import { ExportCsvButton } from '../../exports/ExportCsvButton';
import { adminDocumentReviewsClient } from '../../../../lib/admin-document-reviews-client';
import { useDebouncedUrlFilter } from '../hooks/useDebouncedUrlFilter';
import { useDocumentReviewQueue } from '../hooks/useDocumentReviewQueue';
import { DEFAULT_PAGE_SIZE, readQueueStateFromSearchParams, writeQueueStateToSearchParams } from '../queueUrlState';
import { ListFilterHeader } from '../../shared/ListFilterHeader';

interface DocumentReviewQueueProps {
  /** The Document reviews tab it is shown in, kept in the URL; left out when the page has no tabs. */
  tab?: 'check' | 'all';
}

/**
 * The admin document-review queue: filters, table and pagination, all backed
 * by the URL. The To check tab always lists documents nobody has marked ready,
 * so it has no status filter or counts.
 */
export function DocumentReviewQueue({ tab }: DocumentReviewQueueProps) {
  const { t, language } = useLanguage();
  const { signOut } = useStaffAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const isToCheck = tab === 'check';
  const urlState = readQueueStateFromSearchParams(searchParams);
  const { page } = urlState;
  const filters = useMemo<DocumentReviewQueueFilters>(
    () => (isToCheck ? { ...urlState.filters, status: ['awaiting_check'] } : urlState.filters),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- urlState is rebuilt from searchParams on each render
    [isToCheck, searchParams]
  );

  const query = useDocumentReviewQueue(filters, page);

  const showInUrl = useCallback(
    (nextFilters: DocumentReviewQueueFilters, nextPage: DocumentReviewQueuePage) => {
      const params = writeQueueStateToSearchParams(isToCheck ? { ...nextFilters, status: undefined } : nextFilters, nextPage);
      if (tab) params.set('tab', tab);
      setSearchParams(params);
    },
    [isToCheck, setSearchParams, tab]
  );

  // See CandidateImportForm.tsx's identical comment -- a confirmed-dead
  // session or a deactivated account must end the local session so
  // RequireStaffAuth's redirect-to-login takes over.
  useEffect(() => {
    if (query.error?.code === 'SESSION_EXPIRED') {
      signOut('expired');
    } else if (query.error?.code === 'INACTIVE_ACCOUNT') {
      signOut('manual');
    }
  }, [query.error, signOut]);

  const updateFilters = useCallback(
    (patch: Partial<typeof filters>, resetPage = true) => {
      const nextFilters = { ...filters, ...patch };
      const nextPage = resetPage ? { ...page, number: 1 } : page;
      showInUrl(nextFilters, nextPage);
    },
    [filters, page, showInUrl]
  );

  const [candidateIdDraft, setCandidateIdDraft] = useDebouncedUrlFilter(
    filters.candidatePublicId ?? '',
    (value) => updateFilters({ candidatePublicId: value || undefined })
  );
  const [projectDraft, setProjectDraft] = useDebouncedUrlFilter(filters.projectCode ?? '', (value) =>
    updateFilters({ projectCode: value || undefined })
  );
  const [countryDraft, setCountryDraft] = useDebouncedUrlFilter(filters.countryCode ?? '', (value) =>
    updateFilters({ countryCode: value || undefined })
  );

  const toggleStatus = (status: QueueStatusFilter) => {
    const current = filters.status ?? [];
    const next = current.includes(status) ? current.filter((s) => s !== status) : [...current, status];
    updateFilters({ status: next });
  };

  const clearFilters = () => {
    setCandidateIdDraft('');
    setProjectDraft('');
    setCountryDraft('');
    setSearchParams(tab ? { tab } : {});
  };

  const hasActiveFilters =
    Boolean(
      filters.candidatePublicId || filters.projectCode || filters.countryCode || filters.submittedFrom || filters.submittedTo || filters.registeredFrom || filters.registeredTo
    ) ||
    (!isToCheck &&
      ((filters.status ?? []).length !== 2 ||
        !(filters.status ?? []).includes('pending_review') ||
        !(filters.status ?? []).includes('partially_reviewed')));

  const columns: DataTableColumn<DocumentReviewQueueItem>[] = [
    {
      key: 'candidate',
      header: t('adminDocumentReviewColumnCandidate'),
      render: (row) => (
        <div className="flex min-w-[210px] items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-subtle text-sm font-semibold text-brand">
            {row.candidate.fullName.trim().charAt(0).toUpperCase() || 'C'}
          </div>
          <div className="min-w-0">
            <Link to={`/admin/document-reviews/${row.id}`} className="block truncate font-semibold text-brand hover:underline">
              {row.candidate.fullName}
            </Link>
            <div className="mt-0.5 text-xs text-text-tertiary">{row.assignment.registrationNumber}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'assignment',
      header: t('adminDocumentReviewColumnAssignment'),
      render: (row) => (
        <div className="min-w-[180px]">
          <div className="font-medium text-text-primary">
            {referenceDisplayName(row.assignment.project, t('adminDocumentReviewNameUnavailable'))}
          </div>
          <div className="mt-0.5 text-xs text-text-tertiary">
            {referenceDisplayName(row.assignment.country, t('adminDocumentReviewNameUnavailable'))} ·{' '}
            {referenceDisplayName(row.assignment.craft, t('adminDocumentReviewNameUnavailable'))}
          </div>
        </div>
      ),
    },
    {
      key: 'submitted',
      header: t('adminDocumentReviewColumnSubmitted'),
      render: (row) => formatDate(row.submittedAt, language, { dateStyle: 'medium', timeStyle: 'short' }),
    },
    {
      key: 'status',
      header: t('adminDocumentReviewColumnStatus'),
      render: (row) => <Badge tone={REVIEW_STATE_TONES[row.review.reviewState]}>{t(REVIEW_STATE_KEYS[row.review.reviewState])}</Badge>,
    },
    {
      key: 'documents',
      header: t('adminDocumentReviewColumnDocuments'),
      render: (row) => (
        <div className="flex gap-1 text-xs">
          <Badge tone="info">{row.review.pendingReview}</Badge>
          <Badge tone="success">{row.review.verified}</Badge>
          <Badge tone="danger">{row.review.rejected}</Badge>
        </div>
      ),
    },
  ];
  const documentTotal = SUMMARY_ROWS.reduce((total, row) => total + (query.data?.summary?.[row.key] ?? 0), 0);

  return (
    <div>
      {isToCheck ? <p className="mb-4 text-sm text-text-secondary">{t('adminDocumentReviewToCheckIntro')}</p> : null}

      {query.data?.summary && !isToCheck ? (
        <Card noPadding className="mb-5 p-4 sm:p-5">
          <div className="mb-3 flex items-end justify-between gap-4">
            <div>
              <h2 className="font-semibold text-text-primary">{t('adminDocumentReviewSummaryTitle')}</h2>
              <p className="text-xs text-text-secondary">{t('adminDocumentReviewSummarySubtitle')}</p>
            </div>
          </div>
          <div className={`grid items-center gap-5 ${documentTotal > 0 ? 'lg:grid-cols-[170px_minmax(0,1fr)]' : ''}`}>
            {/* Phones skip the donut: the tiles beside it carry the same numbers. With
                nothing to chart there is no donut, so its centre total is left out too. */}
            <div className={`relative mx-auto hidden ${documentTotal > 0 ? 'sm:block' : ''}`}>
              <CategoryDonutChart
                data={SUMMARY_ROWS.map((row) => ({
                  key: row.key,
                  label: t(row.labelKey as TranslationKey),
                  value: query.data?.summary[row.key] ?? 0,
                  tone: DOCUMENT_REVIEW_ROW_STYLE[row.key]?.tone,
                }))}
              />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold tracking-tight text-text-primary">{documentTotal}</span>
                <span className="text-[11px] font-medium text-text-tertiary">{t('adminDocumentReviewTotalLabel')}</span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-5">
              {SUMMARY_ROWS.map((row) => {
                const style = DOCUMENT_REVIEW_ROW_STYLE[row.key];
                const tone = style?.tone ?? 'neutral';
                const Icon = style?.icon ?? Clock;
                return (
                  <button
                    type="button"
                    key={row.key}
                    aria-pressed={(filters.status ?? []).length === 1 && filters.status?.[0] === row.status}
                    onClick={() => updateFilters({ status: [row.status] })}
                    className={`relative overflow-hidden rounded-xl border border-border border-t-4 p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 sm:p-4 ${SUMMARY_CARD_STYLE[tone]} ${
                      (filters.status ?? []).length === 1 && filters.status?.[0] === row.status
                        ? 'ring-2 ring-brand/25'
                        : ''
                    }`}
                  >
                    <div className="mb-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-surface-raised/75 sm:mb-3 sm:h-8 sm:w-8">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="text-2xl font-bold tracking-tight sm:text-3xl">{query.data?.summary[row.key] ?? 0}</div>
                    <div className="mt-0.5 text-xs font-semibold text-text-secondary">{t(row.labelKey as TranslationKey)}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </Card>
      ) : null}

      <Card className="mb-5 p-5">
        <ListFilterHeader
          title={t('adminDocumentReviewFilterTitle')}
          description={t('adminDocumentReviewFilterSubtitle')}
          sort={{
            label: t('adminListSortLabel'),
            value: filters.sort ?? 'submitted_at',
            options: [
              { value: 'submitted_at', label: t('adminDocumentReviewSortOldest') },
              { value: '-submitted_at', label: t('adminDocumentReviewSortNewest') },
            ],
            onChange: (value) => updateFilters({ sort: value === '-submitted_at' ? '-submitted_at' : undefined }),
          }}
          advanced={{
            label: t('adminListAdvancedFilters'),
            open: showAdvancedFilters,
            onToggle: () => setShowAdvancedFilters((value) => !value),
          }}
        />
        {isToCheck ? null : (
          <div className="flex flex-wrap gap-2">
            {FILTERABLE_QUEUE_STATUSES.map((status) => (
              <FilterChip key={status} selected={(filters.status ?? []).includes(status)} onClick={() => toggleStatus(status)}>
                {t(QUEUE_STATUS_KEYS[status] as TranslationKey)}
              </FilterChip>
            ))}
          </div>
        )}
        {showAdvancedFilters ? <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            label={t('adminDocumentReviewFilterCandidateIdLabel')}
            value={candidateIdDraft}
            onChange={(event) => setCandidateIdDraft(event.target.value)}
          />
          <Input
            label={t('adminDocumentReviewFilterProjectLabel')}
            value={projectDraft}
            onChange={(event) => setProjectDraft(event.target.value)}
          />
          <Input
            label={t('adminDocumentReviewFilterCountryLabel')}
            value={countryDraft}
            onChange={(event) => setCountryDraft(event.target.value)}
          />
          <Input
            type="datetime-local"
            label={t('adminDocumentReviewFilterSubmittedFromLabel')}
            value={isoToDatetimeLocalValue(filters.submittedFrom)}
            onChange={(event) => updateFilters({ submittedFrom: datetimeLocalValueToIso(event.target.value) })}
          />
          <Input
            type="datetime-local"
            label={t('adminDocumentReviewFilterSubmittedToLabel')}
            value={isoToDatetimeLocalValue(filters.submittedTo)}
            onChange={(event) => updateFilters({ submittedTo: datetimeLocalValueToIso(event.target.value) })}
          />
          {/* The candidate's registered dates: one import batch's documents. */}
          <RegisteredDateRangeInputs value={filters} onChange={updateFilters} t={t} />
        </div> : null}
        {hasActiveFilters ? (
          <div className="mt-4">
            <button type="button" onClick={clearFilters} className="text-sm font-medium text-brand hover:underline">
              {t('adminDocumentReviewClearFilters')}
            </button>
          </div>
        ) : null}
      </Card>

      <div className="mb-3 flex justify-end">
        <ExportCsvButton download={() => adminDocumentReviewsClient.exportQueue(filters)} disabled={!query.data?.pagination?.totalCount} />
      </div>

      <QueueContent
        query={query}
        columns={columns}
        page={page}
        onPageChange={(number) => showInUrl(filters, { ...page, number })}
        hasActiveFilters={hasActiveFilters}
        t={t}
      />
    </div>
  );
}

interface QueueContentProps {
  query: ReturnType<typeof useDocumentReviewQueue>;
  columns: DataTableColumn<DocumentReviewQueueItem>[];
  page: { number?: number; size?: number };
  onPageChange: (page: number) => void;
  hasActiveFilters: boolean;
  t: (key: TranslationKey) => string;
}

function QueueContent({ query, columns, page, onPageChange, hasActiveFilters, t }: QueueContentProps) {
  if (query.isLoading) {
    return <LoadingState message={t('loading')} />;
  }

  if (query.isError && !query.data) {
    const error = query.error;
    if (error?.code === 'OFFLINE') {
      return <OfflineState title={t('dsOfflineTitle')} description={t('dsOfflineDescription')} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
    }
    if (error?.code === 'REVIEW_NOT_ALLOWED' || error?.code === 'FORBIDDEN') {
      return <ForbiddenState title={t('dsForbiddenTitle')} description={t('staffAuthForbiddenError')} />;
    }
    if (error?.code === 'SESSION_EXPIRED' || error?.code === 'INACTIVE_ACCOUNT') {
      // signOut() (triggered above) hands off to RequireStaffAuth's own redirect -- nothing further to render here.
      return null;
    }
    const messageKey = (error ? ADMIN_DOCUMENT_REVIEW_ERROR_KEYS[error.code] : 'somethingWentWrong') as TranslationKey;
    return <ErrorState message={error?.message || t(messageKey)} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
  }

  const result = query.data;
  const items = result?.items ?? [];
  const pagination = result?.pagination;

  if (items.length === 0) {
    return hasActiveFilters ? (
      <EmptyState title={t('adminDocumentReviewEmptyFilteredTitle')} description={t('adminDocumentReviewEmptyFilteredDescription')} />
    ) : (
      <EmptyState title={t('adminDocumentReviewEmptyQueueTitle')} description={t('adminDocumentReviewEmptyQueueDescription')} />
    );
  }

  return (
    <div>
      {query.isError ? (
        <div className="mb-4">
          <RetryBanner message={t('adminDocumentReviewQueueLoadError')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
        </div>
      ) : null}
      <Card noPadding className="min-w-0 overflow-hidden [&_tbody_tr:nth-child(even)]:bg-surface-sunken/45 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-brand-subtle/40">
        <DataTable columns={columns} rows={items} getRowId={(row) => row.id} />
      </Card>
      {pagination ? (
        <div className="mt-4">
          <Pagination
            page={pagination.page || page.number || 1}
            pageCount={pagination.totalPages}
            onPageChange={onPageChange}
            previousLabel={t('dsPreviousPage')}
            nextLabel={t('dsNextPage')}
          />
        </div>
      ) : null}
    </div>
  );
}
