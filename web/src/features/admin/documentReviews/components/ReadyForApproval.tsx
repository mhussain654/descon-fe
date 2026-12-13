import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CheckCheck } from 'lucide-react';
import { READY_BANK_DETAIL_KEYS, READY_BANK_DETAIL_TONES } from '../../../../../../shared/adminDocumentApprovals/labels';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import { interpolate } from '../../../../../../shared/i18n/interpolate';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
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
  ValidationMessage,
  type DataTableColumn,
} from '../../../../design-system';
import type { ReadyCandidate, ReadyFilters } from '../../../../lib/admin-document-approvals-client';
import { useCountries, useCrafts } from '../../candidates/hooks/useReferenceData';
import { useDebouncedUrlFilter } from '../hooks/useDebouncedUrlFilter';
import { useDocumentApprovalAccess } from '../hooks/useDocumentApprovalAccess';
import { newApprovalIdempotencyKey, useApprovalPreview, useApproveReady, useReadyCandidates } from '../hooks/useReadyForApproval';
import { ApprovalBatchResult } from './ApprovalBatchResult';
import { ApproveAllCandidatesDialog } from './ApproveAllCandidatesDialog';

/**
 * Candidates whose documents are all checked, for staff who approve: open one,
 * or approve everyone the filters show. The filters, page and the approval
 * being followed are in the URL, so a reload keeps them.
 */
export function ReadyForApproval() {
  const { t, language } = useLanguage();
  const { signOut } = useStaffAuth();
  const { canApproveAllCandidates } = useDocumentApprovalAccess();
  const [searchParams, setSearchParams] = useSearchParams();
  const countries = useCountries();
  const crafts = useCrafts();
  const page = Math.max(Number(searchParams.get('page')) || 1, 1);
  const batchId = searchParams.get('batch') ?? undefined;
  const filters: ReadyFilters = {
    search: searchParams.get('search') || undefined,
    countryCode: searchParams.get('country') || undefined,
    craftCode: searchParams.get('craft') || undefined,
  };
  const query = useReadyCandidates(filters, page);
  const preview = useApprovalPreview();
  const approve = useApproveReady();
  const [idempotencyKey, setIdempotencyKey] = useState('');

  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'ready');
    next.delete('page');
    Object.entries(changes).forEach(([name, value]) => (value ? next.set(name, value) : next.delete(name)));
    setSearchParams(next);
  };
  const [searchDraft, setSearchDraft] = useDebouncedUrlFilter(filters.search ?? '', (value) => update({ search: value || undefined }));

  const errorCode = query.error?.code ?? preview.error?.code ?? approve.error?.code;
  useEffect(() => {
    if (errorCode === 'SESSION_EXPIRED') signOut('expired');
    else if (errorCode === 'INACTIVE_ACCOUNT') signOut('manual');
  }, [errorCode, signOut]);

  // Approving or rejecting the last one of a page leaves that page empty.
  const lastPage = query.data?.totalPages;
  useEffect(() => {
    if (lastPage && page > lastPage && !query.isPlaceholderData) update({ page: lastPage > 1 ? String(lastPage) : undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the page falls off the end
  }, [lastPage, page, query.isPlaceholderData]);

  const openConfirm = () => {
    approve.reset();
    setIdempotencyKey(newApprovalIdempotencyKey());
    preview.mutate(filters);
  };
  const confirm = (evidence: Record<string, string>) => {
    if (!preview.data || approve.isPending) return;
    approve.mutate(
      { input: { candidateIds: preview.data.candidateIds, evidence }, idempotencyKey },
      {
        onSuccess: (batch) => {
          preview.reset();
          update({ batch: batch.id });
        },
      }
    );
  };

  const hasFilters = Boolean(filters.search || filters.countryCode || filters.craftCode);
  const total = query.data?.totalCount ?? 0;

  return (
    <div className="space-y-5">
      {batchId ? <ApprovalBatchResult batchId={batchId} onDismiss={() => update({ batch: undefined })} /> : null}

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold text-text-primary">{t('adminDocumentReviewTabReady')}</h2>
            <p className="mt-0.5 text-sm text-text-secondary">{t('adminDocumentApprovalIntro')}</p>
          </div>
          {canApproveAllCandidates ? (
            <Button
              type="button"
              leadingIcon={<CheckCheck className="h-4 w-4" aria-hidden="true" />}
              onClick={openConfirm}
              loading={preview.isPending}
              disabled={total === 0 || query.isPlaceholderData}
            >
              {interpolate(t('adminDocumentApprovalApproveAllAction'), { count: formatNumber(total, language) })}
            </Button>
          ) : null}
        </div>
        {preview.isError ? (
          <div className="mt-3">
            <ValidationMessage tone="error">{preview.error.message || t('somethingWentWrong')}</ValidationMessage>
          </div>
        ) : null}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            type="search"
            label={t('adminDocumentApprovalSearchLabel')}
            placeholder={t('adminDocumentApprovalSearchPlaceholder')}
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          <Select
            label={t('adminDocumentReviewColumnCountry')}
            value={filters.countryCode ?? ''}
            onChange={(event) => update({ country: event.target.value || undefined })}
            options={[
              { value: '', label: t('adminDocumentApprovalAllCountries') },
              ...(countries.data ?? []).map((country) => ({ value: country.code, label: country.name })),
            ]}
          />
          <Select
            label={t('adminDocumentReviewColumnCraft')}
            value={filters.craftCode ?? ''}
            onChange={(event) => update({ craft: event.target.value || undefined })}
            options={[
              { value: '', label: t('adminBulkStageAllCrafts') },
              ...(crafts.data ?? []).map((craft) => ({ value: craft.code, label: craft.name })),
            ]}
          />
        </div>
      </Card>

      <ReadyList query={query} hasFilters={hasFilters} page={page} onPageChange={(number) => update({ page: String(number) })} />

      {preview.data ? (
        <ApproveAllCandidatesDialog
          preview={preview.data}
          onClose={() => (approve.isPending ? undefined : preview.reset())}
          onConfirm={confirm}
          isConfirming={approve.isPending}
          errorMessage={approve.isError ? approve.error.message || t('somethingWentWrong') : undefined}
        />
      ) : null}
      <span className="sr-only" role="status">
        {query.data ? interpolate(t('adminDocumentReviewReadyCount'), { count: formatNumber(total, language) }) : ''}
      </span>
    </div>
  );
}

interface ReadyListProps {
  query: ReturnType<typeof useReadyCandidates>;
  hasFilters: boolean;
  page: number;
  onPageChange: (page: number) => void;
}

function ReadyList({ query, hasFilters, page, onPageChange }: ReadyListProps) {
  const { t, language } = useLanguage();
  if (query.isLoading) return <LoadingState message={t('loading')} />;
  if (query.isError && !query.data) {
    const { code, message } = query.error;
    if (code === 'SESSION_EXPIRED' || code === 'INACTIVE_ACCOUNT') return null;
    if (code === 'FORBIDDEN') return <ForbiddenState title={t('dsForbiddenTitle')} description={t('staffAuthForbiddenError')} />;
    if (code === 'OFFLINE') {
      return <OfflineState title={t('dsOfflineTitle')} description={t('dsOfflineDescription')} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
    }
    return <ErrorState message={message || t('somethingWentWrong')} retryLabel={t('retry')} onRetry={() => query.refetch()} />;
  }

  const candidates = query.data?.candidates ?? [];
  if (candidates.length === 0) {
    return (
      <EmptyState
        title={t(hasFilters ? 'adminDocumentApprovalEmptyFilteredTitle' : 'adminDocumentApprovalEmptyTitle')}
        description={t(hasFilters ? 'adminDocumentApprovalEmptyFilteredDescription' : 'adminDocumentApprovalEmptyDescription')}
      />
    );
  }

  const columns: DataTableColumn<ReadyCandidate>[] = [
    {
      key: 'candidate',
      header: t('adminDocumentReviewColumnCandidate'),
      render: (row) => (
        <div className="min-w-[180px]">
          <Link to={`/admin/candidates/${encodeURIComponent(row.id)}?tab=documents`} className="font-semibold text-brand hover:underline">
            {row.fullName}
          </Link>
          <div className="mt-0.5 text-xs text-text-tertiary">{row.registrationNumber}</div>
        </div>
      ),
    },
    {
      key: 'campaign',
      header: t('adminDocumentApprovalColumnCampaign'),
      render: (row) => (
        <div className="min-w-[160px]">
          <div className="font-medium text-text-primary">{row.campaignName ?? t('notAvailable')}</div>
          <div className="mt-0.5 text-xs text-text-tertiary">
            {row.country.name} · {row.craft.name}
          </div>
        </div>
      ),
    },
    {
      key: 'checked',
      header: t('adminDocumentApprovalColumnChecked'),
      render: (row) =>
        interpolate(t('adminDocumentApprovalCheckedCount'), {
          count: formatNumber(row.checkedCount, language),
          waiting: formatNumber(row.waitingCount, language),
        }),
    },
    {
      key: 'checkedBy',
      header: t('adminDocumentApprovalColumnCheckedBy'),
      render: (row) => (row.checkedBy.length > 0 ? row.checkedBy.map((actor) => staffActorLabel(actor, t)).join(', ') : t('notAvailable')),
    },
    {
      key: 'readySince',
      header: t('adminDocumentApprovalColumnReadySince'),
      render: (row) => formatDate(row.readyAt, language, { dateStyle: 'medium', timeStyle: 'short' }),
    },
    {
      key: 'bank',
      header: t('adminDocumentApprovalColumnBank'),
      render: (row) => <Badge tone={READY_BANK_DETAIL_TONES[row.bankDetailStatus]}>{t(READY_BANK_DETAIL_KEYS[row.bankDetailStatus])}</Badge>,
    },
  ];

  return (
    <div>
      {query.isError ? (
        <div className="mb-4">
          <RetryBanner message={t('adminDocumentReviewQueueLoadError')} retryLabel={t('retry')} onRetry={() => query.refetch()} />
        </div>
      ) : null}
      <Card noPadding className="min-w-0 overflow-hidden">
        <DataTable columns={columns} rows={candidates} getRowId={(row) => row.id} />
      </Card>
      <div className="mt-4">
        <Pagination
          page={page}
          pageCount={query.data?.totalPages ?? 1}
          onPageChange={onPageChange}
          previousLabel={t('dsPreviousPage')}
          nextLabel={t('dsNextPage')}
        />
      </div>
    </div>
  );
}
