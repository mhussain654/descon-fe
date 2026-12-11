import { useCallback, useEffect, useRef, useState } from 'react';
import { useCampaignStageCodes } from '../../campaigns/hooks/useCampaigns';
import { Link, useSearchParams } from 'react-router';
import { Users } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { useStaffAuth } from '../../../../contexts/StaffAuthContext';
import {
  Badge,
  Button,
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
import { ADMIN_CANDIDATE_ERROR_KEYS } from '../../../../../../shared/adminCandidates/errorMessages';
import { displayRegistrationNumber, isRegistrationNumberFilter } from '../../../../../../shared/registrationNumber';
import type {
  AdminCandidateDetail,
  AdminCandidateListFilters,
  AdminCandidateListSort,
  AdminCandidateStatusSummaryRow,
} from '../../../../lib/admin-candidates-client';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import type { AdminCandidateBoardingPassFilter } from '../../../../../../shared/adminCandidates/types';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { CategoryBarChart } from '../../reports/components/ReportCharts';
import { CANDIDATE_LIST_STAGE_LABEL_KEYS } from '../../../../../../shared/adminCandidates/workflowStageLabels';
import { adminCandidateClient } from '../../../../lib/admin-candidates-client';
import { useDebouncedUrlFilter } from '../../documentReviews/hooks/useDebouncedUrlFilter';
import { ExportCsvButton } from '../../exports/ExportCsvButton';
import { useCandidateList } from '../hooks/useCandidateList';
import { CountryFilterSelect } from '../../shared/CountryFilterSelect';
import { useCrafts } from '../hooks/useReferenceData';
import type { SmsSender } from '../../../../../../shared/adminCandidateSms/types';
import { RegisteredDateRangeInputs } from '../../shared/RegisteredDateRangeInputs';
import { readCandidateListStateFromSearchParams, writeCandidateListStateToSearchParams } from '../candidateListUrlState';
import { ListFilterHeader } from '../../shared/ListFilterHeader';

function stageLabel(code: string, t: (key: TranslationKey) => string): string {
  const key = CANDIDATE_LIST_STAGE_LABEL_KEYS[code];
  return key ? t(key) : code;
}

function CandidateStatusSummaryCard({ summary, selected, onSelect, graphical = false, t }: { graphical?: boolean; summary?: AdminCandidateStatusSummaryRow[]; selected?: string; onSelect: (code: string | undefined) => void; t: (key: TranslationKey) => string }) {
  if (!summary?.some((row) => row.count > 0)) return null;
  const active = summary.filter((row) => row.count > 0 || row.code === selected)
    .sort((a, b) => Number(b.code === selected) - Number(a.code === selected) || b.count - a.count)
    .slice(0, 4);
  const stageButton = (row: AdminCandidateStatusSummaryRow) => (
    <button key={row.code} type="button" aria-pressed={selected === row.code} onClick={() => onSelect(selected === row.code ? undefined : row.code)}
      className={`flex min-w-0 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-start transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand ${selected === row.code ? 'border-brand bg-brand-subtle text-brand' : 'border-border bg-surface hover:bg-surface-sunken'}`}>
      <span className="text-sm font-medium">{stageLabel(row.code, t)}</span>
      <span className="text-lg font-semibold tabular-nums">{row.count}</span>
    </button>
  );
  return (
    <Card className="mb-4 p-5">
      <h2 className="font-semibold text-text-primary">{t('adminCandidateListStatusSummaryTitle')}</h2>
      <p className="mb-4 mt-1 text-xs text-text-secondary">{t(graphical ? 'adminCandidateListGraphScope' : 'adminCandidateListTopStages')}</p>
      {graphical ? <div className="mb-5 max-h-96 overflow-auto"><div className="min-w-[480px]"><CategoryBarChart data={summary.filter((row) => row.count > 0).map((row) => ({ key: row.code, label: stageLabel(row.code, t), value: row.count }))} /></div></div> : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">{active.map(stageButton)}</div>
      {summary.length > active.length ? (
        <details className="mt-3">
          <summary className="w-fit cursor-pointer rounded text-sm font-semibold text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{t('adminCandidateListAllStages')}</summary>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">{summary.filter((row) => !active.includes(row)).map(stageButton)}</div>
        </details>
      ) : null}
    </Card>
  );
}

const SORT_OPTIONS: { value: AdminCandidateListSort; labelKey: TranslationKey }[] = [
  { value: '-created_at', labelKey: 'adminCandidateListSortNewest' },
  { value: 'created_at', labelKey: 'adminCandidateListSortOldest' },
  { value: 'full_name', labelKey: 'adminCandidateListSortNameAsc' },
  { value: '-full_name', labelKey: 'adminCandidateListSortNameDesc' },
  { value: 'registration_number', labelKey: 'adminCandidateListSortRegistrationNumberAsc' },
  { value: '-registration_number', labelKey: 'adminCandidateListSortRegistrationNumberDesc' },
];

/** The full admin candidate list workspace: search, filters, sort and pagination, all backed by the URL -- mirrors DocumentReviewQueue.tsx's identical structure. */
export function CandidateListWorkspace() {
  const { t, language } = useLanguage();
  const [view, setView] = useState<"list" | "graph">("list");
  const viewTabs = useRef<(HTMLButtonElement | null)[]>([]);
  const { hasPermission, signOut } = useStaffAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { filters, sort, page } = readCandidateListStateFromSearchParams(searchParams);
  const stageCodes = useCampaignStageCodes(filters.status);

  const query = useCandidateList(filters, sort, page);
  // Opens by itself when the URL already carries an advanced filter, so a shared link never hides one.
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(filters.craftCode || filters.boardingPass || filters.registrationNumber || filters.smsSender));
  const crafts = useCrafts();

  // See DocumentReviewQueue.tsx's identical comment -- a confirmed-dead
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
    (patch: Partial<AdminCandidateListFilters>, nextSort: AdminCandidateListSort | undefined = sort) => {
      const nextFilters = { ...filters, ...patch };
      setSearchParams(writeCandidateListStateToSearchParams(nextFilters, nextSort, { ...page, number: 1 }));
    },
    [filters, sort, page, setSearchParams]
  );

  const [searchDraft, setSearchDraft] = useDebouncedUrlFilter(filters.search ?? '', (value) => updateFilters({ search: value || undefined }));
  // Only a whole number or a range (900001-900050) is sent; anything else stays in the box with an error.
  const [fileNumberDraft, setFileNumberDraft] = useDebouncedUrlFilter(filters.registrationNumber ?? '', (value) => {
    if (!value.trim() || isRegistrationNumberFilter(value)) updateFilters({ registrationNumber: value.trim() || undefined });
  });
  const fileNumberInvalid = fileNumberDraft.trim() !== '' && !isRegistrationNumberFilter(fileNumberDraft);

  const clearFilters = () => {
    setSearchDraft('');
    setFileNumberDraft('');
    setSearchParams(new URLSearchParams());
  };

  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.countryCode || filters.projectCode || filters.craftCode || filters.boardingPass || filters.registrationNumber || filters.smsSender || filters.registeredFrom || filters.registeredTo || sort
  );
  const boardingPassCounts = query.data?.boardingPassSummary;

  const columns: DataTableColumn<AdminCandidateDetail>[] = [
    {
      key: 'candidate',
      header: t('adminCandidateListColumnCandidate'),
      phone: 'title',
      render: (row) => (
        <div className="flex items-center gap-3 sm:min-w-[190px]">
          <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-subtle text-sm font-semibold text-brand sm:flex">
            {row.fullName.trim().charAt(0).toUpperCase() || 'C'}
          </div>
          <div className="min-w-0">
            <Link to={`/admin/candidates/${row.id}`} className="block break-words font-semibold text-brand hover:underline sm:truncate">
              {row.fullName}
            </Link>
            <div className="mt-0.5 hidden text-xs text-text-tertiary sm:block">{row.cnic}</div>
          </div>
        </div>
      ),
    },
    // Phones only: the registration number, country and craft under the name.
    {
      key: 'phoneSummary',
      header: t('adminCandidateListColumnRegistrationNumber'),
      phone: 'meta',
      headerClassName: 'sm:hidden',
      cellClassName: 'sm:hidden',
      render: (row) =>
        row.assignment
          ? `${displayRegistrationNumber(row.assignment.registrationNumber) || t('adminCandidateRegistrationNumberNotSet')} · ${row.assignment.country.name} · ${row.assignment.craft.name}`
          : t('notAvailable'),
    },
    { key: 'mobile', header: t('adminCandidateListColumnMobile'), phone: 'hidden', render: (row) => row.mobileNumber },
    {
      key: 'reference',
      header: t('adminCandidateListColumnRegistrationNumber'),
      phone: 'hidden',
      render: (row) =>
        row.assignment
          ? displayRegistrationNumber(row.assignment.registrationNumber) || t('adminCandidateRegistrationNumberNotSet')
          : t('notAvailable'),
    },
    {
      key: 'assignment',
      header: t('adminDocumentReviewColumnAssignment'),
      phone: 'hidden',
      render: (row) =>
        row.assignment ? (
          <div className="min-w-[170px]">
            <div className="font-medium text-text-primary">{row.assignment.project.name}</div>
            <div className="mt-0.5 text-xs text-text-tertiary">
              {row.assignment.country.name}
            </div>
          </div>
        ) : (
          t('notAvailable')
        ),
    },
    {
      key: 'campaign',
      header: t('adminCampaignFieldLabel'),
      phone: 'hidden',
      render: (row) =>
        row.assignment?.campaign ? (
          <span className="whitespace-nowrap" title={row.assignment.campaign.name}>
            {row.assignment.campaign.code}
          </span>
        ) : (
          t('adminCampaignNone')
        ),
    },
    {
      key: 'craft',
      header: t('adminCandidateListColumnCraft'),
      phone: 'hidden',
      render: (row) => (row.assignment ? <span className="whitespace-nowrap">{row.assignment.craft.name}</span> : t('notAvailable')),
    },
    {
      key: 'stage',
      header: t('adminCandidateListColumnStage'),
      phone: 'aside',
      render: (row) => (row.assignment ? <Badge tone="info">{row.assignment.currentWorkflowStage.name}</Badge> : t('notAvailable')),
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
      <div className="admin-page-hero relative mb-5 overflow-hidden rounded-2xl bg-brand shadow-md">
        <div aria-hidden="true" className="absolute -right-14 -top-20 h-52 w-52 rounded-full border-[28px] border-white/10" />
        <div aria-hidden="true" className="absolute -bottom-16 right-40 h-36 w-36 rounded-full bg-white/5" />
        <div className="relative flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="max-w-2xl">
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-white/70">{t('adminCandidateListEyebrow')}</p>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t('adminCandidateListTitle')}</h1>
            <p className="mt-1 text-sm leading-6 text-white/80">{t('adminCandidateListSubtitle')}</p>
          </div>
          {hasPermission('manage_candidates') ? (
            <Link
              to="/admin/candidates/new"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand shadow-sm transition hover:-translate-y-0.5 hover:bg-white/95 hover:shadow-md"
            >
              {t('adminAddCandidate')}
            </Link>
          ) : null}
        </div>
      </div>

      <Card noPadding className="mb-4 p-4 sm:p-5">
        <ListFilterHeader
          title={t('adminCandidateListFilterTitle')}
          sort={{
            label: t('adminListSortLabel'),
            value: sort ?? '',
            options: [
              { value: '', label: t('adminCandidateListSortNewest') },
              ...SORT_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) })),
            ],
            onChange: (value) => updateFilters({}, (value || undefined) as AdminCandidateListSort | undefined),
          }}
          advanced={{
            label: t('adminListAdvancedFilters'),
            open: advancedOpen,
            onToggle: () => setAdvancedOpen((open) => !open),
            controls: 'candidate-list-advanced-search',
          }}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Input
            label={t('adminCandidateListSearchLabel')}
            placeholder={t('adminCandidateListSearchPlaceholder')}
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          {/* On phones only Search shows until Advanced filters is opened, so the
              list itself starts near the top; wider screens always show these. */}
          <div className={advancedOpen ? 'contents' : 'hidden sm:contents'}>
          {/* Country and registration date together pick out one import batch. */}
          <CountryFilterSelect value={filters.countryCode} onChange={(countryCode) => updateFilters({ countryCode })} t={t} />
          <RegisteredDateRangeInputs value={filters} onChange={updateFilters} t={t} />
          <Select
            label={t('adminCandidateListFilterStatusLabel')}
            value={filters.status ?? ''}
            onChange={(event) => updateFilters({ status: event.target.value || undefined })}
            options={[
              { value: '', label: t('adminCandidateListFilterAllStatuses') },
              ...stageCodes.map((code) => ({ value: code, label: stageLabel(code, t) })),
            ]}
          />
          </div>
        </div>
        <div id="candidate-list-advanced-search" hidden={!advancedOpen} className="mt-4 border-t border-border pt-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Select
              label={t('adminCandidateListFilterCraftLabel')}
              value={filters.craftCode ?? ''}
              onChange={(event) => updateFilters({ craftCode: event.target.value || undefined })}
              options={[
                { value: '', label: t('adminCandidateListFilterAllCrafts') },
                ...(crafts.data ?? []).map((craft) => ({ value: craft.code, label: craft.name })),
              ]}
            />
            <Input
              label={t('adminCandidateListFilterFileNumberLabel')}
              placeholder={t('adminCandidateListFilterFileNumberPlaceholder')}
              inputMode="numeric"
              dir="ltr"
              value={fileNumberDraft}
              onChange={(event) => setFileNumberDraft(event.target.value)}
              helperText={fileNumberInvalid ? undefined : t('adminCandidateListFilterFileNumberHelp')}
              errorMessage={fileNumberInvalid ? t('adminCandidateListFilterFileNumberInvalid') : undefined}
            />
            <Select
              label={t('adminCandidateListFilterBoardingPassLabel')}
              value={filters.boardingPass ?? ''}
              onChange={(event) => updateFilters({ boardingPass: (event.target.value || undefined) as AdminCandidateBoardingPassFilter | undefined })}
              options={[
                { value: '', label: t('adminCandidateListFilterBoardingPassAll') },
                { value: 'uploaded', label: interpolate(t('adminCandidateListFilterBoardingPassUploaded'), { count: boardingPassCounts?.uploaded ?? 0 }) },
                { value: 'missing', label: interpolate(t('adminCandidateListFilterBoardingPassMissing'), { count: boardingPassCounts?.missing ?? 0 }) },
              ]}
            />
            <Select
              label={t('adminCandidateListFilterSmsSenderLabel')}
              value={filters.smsSender ?? ''}
              onChange={(event) => updateFilters({ smsSender: (event.target.value || undefined) as SmsSender | undefined })}
              options={[
                { value: '', label: t('adminCandidateListFilterSmsSenderAll') },
                { value: 'masking', label: t('adminCandidateListFilterSmsSenderMasking') },
                { value: 'short_code', label: t('adminCandidateListFilterSmsSenderShortCode') },
              ]}
            />
          </div>
        </div>
        {hasActiveFilters ? (
          <div className="mt-4">
            <button type="button" onClick={clearFilters} className="text-sm font-medium text-brand hover:underline">
              {t('adminCandidateListClearFilters')}
            </button>
          </div>
        ) : null}
      </Card>

      {view === 'list' ? <CandidateStatusSummaryCard summary={query.data?.summary} selected={filters.status} onSelect={(status) => updateFilters({ status })} t={t} /> : null}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
        {view === 'list' && query.data && query.data.items.length > 0 ? (
          <div className="flex items-center gap-2 text-sm text-text-secondary">
            <Users className="h-4 w-4 text-brand" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-text-primary">{query.data.pagination?.totalCount ?? query.data.items.length}</strong>{' '}
              {t('adminCandidateListResultsLabel')}
            </span>
          </div>
        ) : <span />}
      <div className="ms-auto flex flex-wrap items-center gap-3">
      {/* Every candidate the filters match, not just this page. */}
      <ExportCsvButton download={() => adminCandidateClient.exportCandidates(filters, sort)} disabled={!query.data?.pagination?.totalCount} />
      <div role="tablist" aria-label={t('adminCandidateListViewTabs')} className="inline-flex gap-1 rounded-xl border border-border bg-surface p-1">
        {(['list', 'graph'] as const).map((id, index) => (
          <button key={id} ref={(element) => { viewTabs.current[index] = element; }} type="button" role="tab"
            id={`candidate-list-tab-${id}`} aria-controls={`candidate-list-panel-${id}`} aria-selected={view === id} tabIndex={view === id ? 0 : -1}
            onClick={() => setView(id)} onKeyDown={(event) => {
              let target: number | undefined;
              if (event.key === 'Home') target = 0;
              if (event.key === 'End') target = 1;
              if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') target = 1 - index;
              if (target !== undefined) { event.preventDefault(); setView(target === 0 ? 'list' : 'graph'); viewTabs.current[target]?.focus(); }
            }} className={`rounded-lg px-3 py-1.5 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring ${view === id ? 'bg-brand text-white shadow-sm' : 'text-text-secondary hover:bg-surface-sunken'}`}>
            {t(id === 'list' ? 'adminCandidateListViewList' : 'adminCandidateListViewGraph')}
          </button>
        ))}
      </div>
      </div>
      </div>
      <section role="tabpanel" id={`candidate-list-panel-${view}`} aria-labelledby={`candidate-list-tab-${view}`} tabIndex={0} dir={language === 'ur' ? 'rtl' : 'ltr'}>
      <ListContent
        graphical={view === "graph"}
        selected={filters.status}
        onStageSelect={(status) => { updateFilters({ status }); setView("list"); }}
        query={query}
        columns={columns}
        page={page}
        onPageChange={(number) => setSearchParams(writeCandidateListStateToSearchParams(filters, sort, { ...page, number }))}
        hasActiveFilters={hasActiveFilters}
        t={t}
      />
      </section>
    </div>
  );
}

interface ListContentProps {
  graphical: boolean;
  selected?: string;
  onStageSelect: (status: string | undefined) => void;
  query: ReturnType<typeof useCandidateList>;
  columns: DataTableColumn<AdminCandidateDetail>[];
  page: { number?: number; size?: number };
  onPageChange: (page: number) => void;
  hasActiveFilters: boolean;
  t: (key: TranslationKey) => string;
}

function ListContent({ graphical, selected, onStageSelect, query, columns, page, onPageChange, hasActiveFilters, t }: ListContentProps) {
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
      return <ForbiddenState title={t('dsForbiddenTitle')} description={t('staffAuthForbiddenError')} />;
    }
    if (error?.code === 'SESSION_EXPIRED' || error?.code === 'INACTIVE_ACCOUNT') {
      // signOut() (triggered above) hands off to RequireStaffAuth's own redirect -- nothing further to render here.
      return null;
    }
    const messageKey = (error ? ADMIN_CANDIDATE_ERROR_KEYS[error.code] : 'somethingWentWrong') as TranslationKey;
    return <ErrorState message={error?.message || t(messageKey)} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
  }

  const result = query.data;
  const items = result?.items ?? [];
  const pagination = result?.pagination;

  if (graphical) {
    return <>
      {query.isError ? <RetryBanner message={t('adminCandidateListLoadError')} retryLabel={t('retry')} onRetry={() => query.refetch()} /> : null}
      {result?.summary?.some((row) => row.count > 0) ? <CandidateStatusSummaryCard summary={result.summary} selected={selected} onSelect={onStageSelect} graphical t={t} /> : <EmptyState title={t('adminCandidateListGraphEmpty')} description={t('adminCandidateListGraphScope')} />}
    </>;
  }

  if (items.length === 0) {
    return hasActiveFilters ? (
      <EmptyState title={t('adminCandidateListEmptyFilteredTitle')} description={t('adminCandidateListEmptyFilteredDescription')} />
    ) : (
      <EmptyState title={t('adminCandidateListEmptyTitle')} description={t('adminCandidateListEmptyDescription')} />
    );
  }

  return (
    <div>
      {query.isError ? (
        <div className="mb-4">
          <RetryBanner message={t('adminCandidateListLoadError')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
        </div>
      ) : null}
      <Card noPadding className="min-w-0 overflow-hidden [&_tbody_tr:nth-child(even)]:bg-surface-sunken/45 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-brand-subtle/40">
        <DataTable columns={columns} rows={items} getRowId={(row) => row.id} phoneLayout="list" />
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
