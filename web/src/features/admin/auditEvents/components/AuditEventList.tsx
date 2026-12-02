import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ClipboardList, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import {
  Badge,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  ForbiddenState,
  Input,
  LoadingState,
  OfflineState,
  Pagination,
  RetryBanner,
  Select,
  type DataTableColumn,
} from '../../../../design-system';
import { formatDate } from '../../../../../../shared/i18n/locale';
import { AUDIT_EVENT_ERROR_KEYS } from '../../../../../../shared/adminAuditEvents/errorMessages';
import type { AuditEvent, AuditEventEntityTypeSummaryRow, AuditEventListFilters, AuditEventListSort } from '../../../../lib/admin-audit-events-client';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { CategoryBarChart } from '../../reports/components/ReportCharts';
import { useAuditEventList } from '../hooks/useAuditEventList';
import { approvedMetadataEntries, fieldChangeRows } from '../auditEventMetadata';
import {
  DEFAULT_PAGE_SIZE,
  readAuditEventListStateFromSearchParams,
  writeAuditEventListStateToSearchParams,
} from '../auditEventListUrlState';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';

/**
 * Renders metadata as a compact, read-only key/value listing -- never a raw
 * JSON blob, and never an editable field (this explorer has no edit
 * affordance anywhere, matching the backend's read-only-by-design route).
 * Only allowlisted keys are shown (see auditEventMetadata.ts) and every
 * value is safely formatted -- never `String(value)`, which would render a
 * nested object as the literal text "[object Object]" and could surface a
 * field this module never approved for display.
 */
function MetadataSummary({ metadata, changesLabel }: { metadata: Record<string, unknown>; changesLabel: string }) {
  const entries = approvedMetadataEntries(metadata);
  const changes = fieldChangeRows(metadata);
  if (entries.length === 0 && changes.length === 0) return <span className="text-text-tertiary">—</span>;

  return (
    <div className="space-y-2 text-xs">
      {changes.length > 0 ? (
        <div>
          <div className="font-semibold text-text-primary">{changesLabel}</div>
          <ul className="mt-0.5 space-y-0.5">
            {changes.map((change) => (
              <li key={change.field} className="break-words text-text-secondary">
                <span className="font-medium text-text-tertiary">{change.field}:</span>{' '}
                <span className="line-through decoration-danger/60">{change.from}</span>{' '}
                <span aria-hidden="true">→</span>{' '}
                <span className="font-medium text-text-primary">{change.to}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {entries.length > 0 ? (
        <dl className="space-y-0.5">
          {entries.map(([key, value]) => (
            <div key={key} className="flex gap-1">
              <dt className="font-medium text-text-tertiary">{key}:</dt>
              <dd className="truncate text-text-secondary">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/**
 * The audit explorer: filters, sort and pagination, all backed by the URL
 * -- mirrors PaymentTransactionList.tsx's identical structure. No
 * RequireStaffAuth permission prop on this route -- gating happens here via
 * the query's own FORBIDDEN state, same as PaymentTransactionList.
 */
export function AuditEventList() {
  const { t, language } = useLanguage();
  const { signOut } = useStaffAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { filters, sort, page } = readAuditEventListStateFromSearchParams(searchParams);

  const query = useAuditEventList(filters, sort, page);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  useEffect(() => {
    if (query.error?.code === 'SESSION_EXPIRED') {
      signOut('expired');
    } else if (query.error?.code === 'INACTIVE_ACCOUNT') {
      signOut('manual');
    }
  }, [query.error, signOut]);

  const updateFilters = useCallback(
    (patch: Partial<AuditEventListFilters>, nextSort: AuditEventListSort | undefined = sort) => {
      const nextFilters = { ...filters, ...patch };
      setSearchParams(writeAuditEventListStateToSearchParams(nextFilters, nextSort, { ...page, number: 1 }));
    },
    [filters, sort, page, setSearchParams]
  );

  const clearFilters = () => setSearchParams(new URLSearchParams());

  const hasActiveFilters = Boolean(
    filters.actor || filters.action || filters.entityType || filters.candidate || filters.occurredFrom || filters.occurredTo || sort
  );

  const columns: DataTableColumn<AuditEvent>[] = [
    {
      key: 'occurred',
      header: t('adminAuditEventColumnOccurred'),
      render: (row) => formatDate(row.occurredAt, language, { dateStyle: 'medium', timeStyle: 'short' }),
    },
    {
      key: 'actor',
      header: t('adminAuditEventColumnActor'),
      render: (row) =>
        row.actor ? (
          <div>
            <div className="font-medium text-text-primary">{staffActorLabel(row.actor, t)}</div>
            <div className="text-xs text-text-tertiary">{row.actor.id}</div>
          </div>
        ) : (
          <span className="text-text-tertiary">{t('adminAuditEventSystemActor')}</span>
        ),
    },
    {
      key: 'action',
      header: t('adminAuditEventColumnAction'),
      render: (row) => <Badge tone="neutral">{row.actionCode}</Badge>,
    },
    {
      key: 'entity',
      header: t('adminAuditEventColumnEntity'),
      render: (row) => (
        <div>
          <div className="text-text-primary">{row.entityType}</div>
          {row.candidateName ? <div className="text-xs font-medium text-text-secondary">{row.candidateName}</div> : null}
          {row.candidateId ? <div className="text-xs text-text-tertiary">{row.candidateId}</div> : null}
        </div>
      ),
    },
    {
      key: 'details',
      header: t('adminAuditEventColumnDetails'),
      render: (row) => <MetadataSummary metadata={row.metadata} changesLabel={t('adminAuditEventChangesLabel')} />,
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <div className="admin-page-hero relative mb-5 overflow-hidden rounded-2xl bg-brand shadow-md">
        <div aria-hidden="true" className="absolute -right-14 -top-20 h-52 w-52 rounded-full border-[28px] border-white/10" />
        <div className="relative flex items-center gap-4 px-6 py-7 lg:px-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-white"><ClipboardList className="h-5 w-5" /></div>
          <div><p className="mb-1 text-xs font-semibold uppercase tracking-widest text-white/70">{t('adminAuditEventEyebrow')}</p><h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t('adminAuditEventTitle')}</h1><p className="mt-1 text-sm text-white/80">{t('adminAuditEventSubtitle')}</p></div>
        </div>
      </div>

      {query.data ? (
        <div className="mb-5 sm:max-w-xs">
          <AuditMetric icon={ShieldCheck} label={t('adminAuditEventMetricTotal')} value={query.data.pagination.totalCount} className="border-t-brand bg-brand-subtle/45 text-brand" />
        </div>
      ) : null}

      <TopEntityTypesCard summary={query.data?.summary} t={t} />

      <Card className="mb-5 p-5">
        <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-semibold text-text-primary">{t('adminAuditEventFilterTitle')}</h2><p className="text-xs text-text-secondary">{t('adminAuditEventFilterDescription')}</p></div><button type="button" onClick={() => setShowAdvancedFilters((current) => !current)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium text-text-secondary hover:bg-surface-sunken" aria-expanded={showAdvancedFilters}><SlidersHorizontal className="h-4 w-4" />{t('adminAuditEventAdvancedFilters')}<ChevronDown className={`h-4 w-4 transition-transform ${showAdvancedFilters ? 'rotate-180' : ''}`} /></button></div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label={t('adminAuditEventFilterActorLabel')}
            placeholder={t('adminAuditEventFilterActorPlaceholder')}
            value={filters.actor ?? ''}
            onChange={(event) => updateFilters({ actor: event.target.value || undefined })}
          />
          <Input
            label={t('adminAuditEventFilterActionLabel')}
            placeholder={t('adminAuditEventFilterActionPlaceholder')}
            value={filters.action ?? ''}
            onChange={(event) => updateFilters({ action: event.target.value || undefined })}
          />
          <Input
            label={t('adminAuditEventFilterEntityTypeLabel')}
            placeholder={t('adminAuditEventFilterEntityTypePlaceholder')}
            value={filters.entityType ?? ''}
            onChange={(event) => updateFilters({ entityType: event.target.value || undefined })}
          />
        </div>
        {showAdvancedFilters ? <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border-subtle pt-4 sm:grid-cols-2 lg:grid-cols-4"><Input label={t('adminAuditEventFilterCandidateLabel')} placeholder={t('adminAuditEventFilterCandidatePlaceholder')} value={filters.candidate ?? ''} onChange={(event) => updateFilters({ candidate: event.target.value || undefined })} /><Input type="date" label={t('adminAuditEventFilterFromLabel')} value={filters.occurredFrom ?? ''} onChange={(event) => updateFilters({ occurredFrom: event.target.value || undefined })} /><Input type="date" label={t('adminAuditEventFilterToLabel')} value={filters.occurredTo ?? ''} onChange={(event) => updateFilters({ occurredTo: event.target.value || undefined })} /><Select label={t('adminAuditEventSortLabel')} value={sort ?? ''} onChange={(event) => updateFilters({}, (event.target.value || undefined) as AuditEventListSort | undefined)} options={[{ value: '', label: t('adminAuditEventSortOccurredDesc') }, { value: 'occurred_at', label: t('adminAuditEventSortOccurredAsc') }]} /></div> : null}
        {hasActiveFilters ? (
          <div className="mt-4">
            <button type="button" onClick={clearFilters} className="text-sm font-medium text-brand hover:underline">
              {t('adminAuditEventClearFilters')}
            </button>
          </div>
        ) : null}
      </Card>

      <ListContent
        query={query}
        columns={columns}
        page={page}
        onPageChange={(number) => setSearchParams(writeAuditEventListStateToSearchParams(filters, sort, { ...page, number }))}
        hasActiveFilters={hasActiveFilters}
        t={t}
      />
    </div>
  );
}

function AuditMetric({ icon: Icon, label, value, className }: { icon: typeof ShieldCheck; label: string; value: number; className: string }) {
  return <div className={`rounded-xl border border-border border-t-4 p-4 shadow-sm ${className}`}><div className="mb-3 flex items-center justify-between gap-3"><span className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{label}</span><Icon className="h-4 w-4" /></div><div className="text-2xl font-semibold text-text-primary">{value}</div></div>;
}

/**
 * Top 8 observed entity types by count, descending -- real, backend-computed
 * data (Admin::AuditEvents::IndexQuery#summary), not zero-filled (entity_type
 * has no fixed enum). Not a page-scoped approximation over the current
 * page's rows, unlike the metrics this replaced.
 */
function TopEntityTypesCard({ summary, t }: { summary?: AuditEventEntityTypeSummaryRow[]; t: (key: TranslationKey) => string }) {
  if (!summary || summary.length === 0) return null;

  const chartData = summary.map((row) => ({ key: row.code, label: row.code, value: row.count }));

  return (
    <Card className="mb-5 p-5">
      <h2 className="mb-1 font-semibold text-text-primary">{t('adminAuditEventTopEntityTypesTitle')}</h2>
      <p className="mb-4 text-xs text-text-secondary">{t('adminAuditEventTopEntityTypesSubtitle')}</p>
      <CategoryBarChart data={chartData} />
      {/* The chart above is aria-hidden/decorative; this list is the accessible source of truth. */}
      <ul className="mt-4 flex flex-wrap gap-2">
        {chartData.map((row) => (
          <li key={row.key} className="rounded-lg bg-surface-sunken px-3 py-1.5 text-xs text-text-secondary">
            <span className="font-semibold text-text-primary">{row.value}</span> {row.label}
          </li>
        ))}
      </ul>
    </Card>
  );
}

interface ListContentProps {
  query: ReturnType<typeof useAuditEventList>;
  columns: DataTableColumn<AuditEvent>[];
  page: { number?: number; size?: number };
  onPageChange: (page: number) => void;
  hasActiveFilters: boolean;
  t: (key: TranslationKey) => string;
}

function ListContent({ query, columns, page, onPageChange, hasActiveFilters, t }: ListContentProps) {
  if (query.isLoading) {
    return <LoadingState message={t('loading')} />;
  }

  if (query.isError && !query.data) {
    const error = query.error;
    if (error?.code === 'OFFLINE') {
      return (
        <OfflineState title={t('dsOfflineTitle')} description={t('dsOfflineDescription')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
      );
    }
    if (error?.code === 'FORBIDDEN') {
      return <ForbiddenState title={t('dsForbiddenTitle')} description={t('dsForbiddenDescription')} />;
    }
    if (error?.code === 'SESSION_EXPIRED' || error?.code === 'INACTIVE_ACCOUNT') {
      // signOut() (triggered above) hands off to RequireStaffAuth's own redirect -- nothing further to render here.
      return null;
    }
    const messageKey = (error ? AUDIT_EVENT_ERROR_KEYS[error.code] : 'somethingWentWrong') as TranslationKey;
    return <ErrorState message={error?.message || t(messageKey)} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
  }

  const result = query.data;
  const items = result?.items ?? [];
  const pagination = result?.pagination;

  if (items.length === 0) {
    return hasActiveFilters ? (
      <EmptyState title={t('adminAuditEventEmptyFilteredTitle')} description={t('adminAuditEventEmptyFilteredDescription')} />
    ) : (
      <EmptyState title={t('adminAuditEventEmptyTitle')} description={t('adminAuditEventEmptyDescription')} />
    );
  }

  return (
    <div>
      {query.isError ? (
        <div className="mb-4">
          <RetryBanner message={t('adminAuditEventLoadError')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
        </div>
      ) : null}
      <Card noPadding>
        <DataTable columns={columns} rows={items} getRowId={(row) => String(row.id)} />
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
